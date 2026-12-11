package expo.modules.overlaycards

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import android.provider.Settings

// The unlock listener — what turns the daily cards from a timed lottery into
// the reference app's "it meets me when I pick up the phone" behaviour
// (owner decision 2026-08-18, Option A, costs accepted).
//
// ACTION_USER_PRESENT is not delivered to manifest receivers on modern
// Android; hearing it requires a live process, which means a foreground
// service with a visible notification. The service does NOTHING except hold
// this receiver: no polling, no wake locks, no timers — idle cost is the
// notification row. Every stability-playbook rule applies: the unlock handler
// reads a small already-loaded prefs file and delegates the heavy work
// (bitmap decode) to show()'s own background thread.
//
// Lifecycle: started by the module on configure() (master switch on + cards
// written), by BootReceiver after reboot, by the package-replaced receiver
// after an app update, by the Notifee background handler when a reminder is
// delivered, and re-ensured by every alarm fire AND a 15-minute WorkManager
// watchdog (OverlayCardWatchdog — the daily alarm alone let an OEM kill take
// the unlock path down for the rest of the day). It stops itself whenever the
// feature can no longer show anything (switch off → cancelAll, SAW revoked,
// no cards).
// Background-start legality on 12+: holding SYSTEM_ALERT_WINDOW — which this
// whole feature requires — is one of the documented exemptions for starting
// an FGS from the background.
class OverlayCardService : Service() {
  private val receiverLock = Any()
  private val wakeGateLock = Any()
  private var receiver: BroadcastReceiver? = null
  @Volatile private var destroyed = false
  @Volatile private var channelCreated = false
  @Volatile private var cachedNotifKey: String? = null
  @Volatile private var cachedNotif: Notification? = null
  @Volatile private var lastWakeAt = 0L
  @Volatile private var lastScreenOnAt = 0L

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    destroyed = false
    running = true
    liveInstance = this
    startInForeground()
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_USER_PRESENT)   // keyguard dismissed — the unlock
      addAction(Intent.ACTION_SCREEN_ON)      // no-keyguard devices never send USER_PRESENT
    }
    val r = object : BroadcastReceiver() {
      override fun onReceive(c: Context, i: Intent) { onWake(c.applicationContext, i.action) }
    }
    // Offload registerReceiver binder IPC off the main thread so a congested
    // ActivityManagerService cannot ANR service startup (Crashlytics 8625e16e
    // on 1.8.0). Never hold receiverLock across the binder IPC itself so
    // onDestroy() on main never blocks waiting on a slow registration.
    Thread {
      if (destroyed) return@Thread
      val registered = try {
        // System-sent protected broadcasts reach NOT_EXPORTED receivers.
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(r, filter, Context.RECEIVER_NOT_EXPORTED)
        else @Suppress("UnspecifiedRegisterReceiverFlag") registerReceiver(r, filter)
        true
      } catch (e: Throwable) {
        // No receiver -> alarms still work as before.
        false
      }
      if (!registered) return@Thread
      val shouldUnregisterNow = synchronized(receiverLock) {
        if (destroyed) {
          true
        } else {
          receiver = r
          false
        }
      }
      if (shouldUnregisterNow) {
        try { unregisterReceiver(r) } catch (e: Throwable) { }
      }
    }.start()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // EVERY Context.startForegroundService() must be answered by
    // startForeground() inside the system's window — including a start that
    // reaches a service already up (ensure() from the alarm, the 15-minute
    // watchdog, configure on every foreground). Until 2026-09-29 only onCreate
    // answered, so the second start into a running service let the 10 s timer
    // run out: ForegroundServiceDidNotStartInTimeException, fatal and
    // uncatchable, 13 events / 3 users in 30 days, Android 13, mostly in the
    // background. Re-posting the same notification is the cheap, correct answer.
    startInForeground()
    if (!canDraw() || OverlayCardStore.readCards(this).isEmpty()) {
      stopSelf()
      return START_NOT_STICKY
    }
    return START_STICKY
  }

  override fun onDestroy() {
    running = false
    if (liveInstance === this) liveInstance = null
    val toUnregister = synchronized(receiverLock) {
      destroyed = true
      val r = receiver
      receiver = null
      r
    }
    toUnregister?.let { try { unregisterReceiver(it) } catch (e: Throwable) { } }
    cachedNotif = null
    cachedNotifKey = null
    super.onDestroy()
  }

  private fun onWake(ctx: Context, action: String?) {
    // Only debounce BEFORE keyguard check when a real unlocked wake already
    // passed inside the 5s window. Never stamp `lastWakeAt` on a still-locked
    // `ACTION_SCREEN_ON`, otherwise unlocking 0.3–4.9s later drops USER_PRESENT!
    val now = SystemClock.elapsedRealtime()
    if (now - lastWakeAt < 5_000) return
    if (action == Intent.ACTION_SCREEN_ON) {
      if (now - lastScreenOnAt < 400) return
      lastScreenOnAt = now
    }

    Thread {
      try {
        if (destroyed) return@Thread
        if (!canDraw()) { stopSelf(); return@Thread }
        if (action != Intent.ACTION_USER_PRESENT) {
          val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
          if (km?.isKeyguardLocked == true) return@Thread   // SCREEN_ON with the lock still up
        }
        synchronized(wakeGateLock) {
          val unlockedNow = SystemClock.elapsedRealtime()
          if (unlockedNow - lastWakeAt < 5_000) return@Thread
          lastWakeAt = unlockedNow
        }
        if (OverlayCardGate.ownAppForeground(ctx)) return@Thread

        // One attempt per unlock — the rotation picks the least-shown eligible
        // card and enforces every cap (period budgets, quiz daily cap,
        // prayer-done suppression, gaps, engagement).
        OverlayCardGate.attemptShow(ctx)
      } catch (e: Throwable) { /* a bad unlock must never crash the service */ }
    }.start()
  }

  private fun canDraw(): Boolean = try {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Settings.canDrawOverlays(this) else true
  } catch (e: Throwable) { false }

  private fun currentNotification(): Notification {
    val key = "${OverlayCardStore.serviceTitle(this)}\n${OverlayCardStore.serviceText(this)}"
    val existing = cachedNotif
    if (existing != null && cachedNotifKey == key) return existing
    return buildForegroundNotification().also {
      cachedNotifKey = key
      cachedNotif = it
    }
  }

  private fun refreshPostedNotificationIfChanged() {
    if (destroyed) return
    val key = "${OverlayCardStore.serviceTitle(this)}\n${OverlayCardStore.serviceText(this)}"
    if (cachedNotif != null && cachedNotifKey == key) return
    try {
      channelCreated = false
      val notif = currentNotification()
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      nm?.notify(NOTIF_ID, notif)
    } catch (_: Throwable) { }
  }

  private fun startInForeground() {
    val notif = currentNotification()
    try {
      if (Build.VERSION.SDK_INT >= 34) {
        startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
      } else {
        startForeground(NOTIF_ID, notif)
      }
    } catch (e: Throwable) {
      // ForegroundServiceStartNotAllowed and friends: degrade to the alarm
      // path rather than crash — the cards keep their pre-service behaviour.
      stopSelf()
    }
  }

  private fun ensureForegroundChannel(nm: NotificationManager?, channelName: String) {
    if (Build.VERSION.SDK_INT < 26 || nm == null) return
    val existing = try { nm.getNotificationChannel(CHANNEL_ID) } catch (_: Throwable) { null }
    if (!channelCreated || existing == null) {
      // Remove legacy IMPORTANCE_MIN channel on upgrade — Android 15 OEMs can
      // reject IMPORTANCE_MIN foreground-service notifications with
      // CannotPostForegroundServiceNotificationException (Play Crash a6242743).
      // IMPORTANCE_LOW stays silent (no sound/vibration/heads-up) and satisfies
      // Android 15's FGS channel validation contract.
      try { nm.deleteNotificationChannel(LEGACY_CHANNEL_ID) } catch (_: Throwable) { }
      val safeName = channelName.ifBlank { "Her Bible" }
      val ch = NotificationChannel(CHANNEL_ID, safeName, NotificationManager.IMPORTANCE_LOW)
      ch.setShowBadge(false)
      ch.setSound(null, null)
      ch.enableVibration(false)
      nm.createNotificationChannel(ch)
      channelCreated = true
    }
  }

  private fun buildForegroundNotification(): Notification {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
    val safeTitle = OverlayCardStore.serviceTitle(this).ifBlank { "Her Bible" }
    val safeText = OverlayCardStore.serviceText(this).ifBlank { "Daily cards are on" }
    ensureForegroundChannel(nm, safeTitle)
    val tap: PendingIntent? = try {
      packageManager.getLaunchIntentForPackage(packageName)?.let {
        PendingIntent.getActivity(this, 2001, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      }
    } catch (e: Throwable) { null }
    // Always use a valid monochrome drawable for smallIcon (never fall back to
    // applicationInfo.icon which can be an adaptive-icon mipmap rejected by
    // Android 15's foreground-service notification validator).
    val icon = resources.getIdentifier("notification_icon", "drawable", packageName)
      .takeIf { it != 0 } ?: android.R.drawable.ic_popup_reminder
    val builder =
      if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL_ID)
      else @Suppress("DEPRECATION") Notification.Builder(this).setPriority(Notification.PRIORITY_LOW)
    return builder
      .setSmallIcon(icon)
      .setContentTitle(safeTitle)
      .setContentText(safeText)
      .setOngoing(true)
      .apply { tap?.let { setContentIntent(it) } }
      .build()
  }

  companion object {
    private const val LEGACY_CHANNEL_ID = "overlay_cards_service"
    private const val CHANNEL_ID = "overlay_cards_service_v2"
    private const val NOTIF_ID = 2101
    // Up between onCreate and onDestroy. ensure() reads it so a running
    // service is not started again: every startForegroundService() has to be
    // answered by startForeground() (onStartCommand now does), and the
    // cheapest answer is not to ask.
    @Volatile private var running = false
    @Volatile private var liveInstance: OverlayCardService? = null

    /** Idempotent: safe to call from configure, boot, every alarm fire, the
     *  package-replaced receiver, the Notifee delivered event and the
     *  15-minute WorkManager watchdog it arms for itself. */
    fun ensure(ctx: Context) {
      try {
        if (OverlayCardStore.readCards(ctx).isEmpty()) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(ctx)) return
        OverlayCardWatchdog.schedule(ctx)
        if (running) {
          liveInstance?.refreshPostedNotificationIfChanged()
          return
        }
        val i = Intent(ctx, OverlayCardService::class.java)
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
      } catch (e: Throwable) { /* background-start denied → next ensure retries */ }
    }

    fun stop(ctx: Context) {
      OverlayCardWatchdog.cancel(ctx)
      try { ctx.stopService(Intent(ctx, OverlayCardService::class.java)) } catch (e: Throwable) { }
    }
  }
}
