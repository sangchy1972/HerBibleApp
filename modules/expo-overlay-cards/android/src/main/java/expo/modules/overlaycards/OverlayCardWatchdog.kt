package expo.modules.overlaycards

import android.content.Context
import android.os.Build
import android.provider.Settings
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

// A 15-minute WorkManager heartbeat for the unlock listener (owner 2026-09-16:
// the card must be there whenever she picks up the phone). Until now the
// service was re-ensured only by our own daily alarms, so an OEM battery-saver
// kill after the morning alarm left the unlock path dead for the rest of the
// day — and on Android 14+ without the exact-alarm grant that alarm itself
// could slide by hours. WorkManager survives process death, reboots and app
// updates on its own and runs inside Doze maintenance windows; ensure() is
// idempotent and cheap (a prefs read, and one startForegroundService only when
// the service is actually down — holding SYSTEM_ALERT_WINDOW is the documented
// exemption for starting a foreground service from the background).
class OverlayCardWatchdogWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
  override fun doWork(): Result {
    try {
      val ctx = applicationContext
      val canDraw = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx)
      if (!canDraw || OverlayCardStore.readCards(ctx).isEmpty()) {
        // Nothing to keep alive: the feature is off or the permission is gone.
        // The next foreground configure() re-arms the heartbeat if that changes.
        OverlayCardWatchdog.cancel(ctx)
        return Result.success()
      }
      OverlayCardService.ensure(ctx)
    } catch (e: Throwable) { /* never fail the chain — the next tick retries */ }
    return Result.success()
  }
}

object OverlayCardWatchdog {
  private const val NAME = "her_bible_overlay_watchdog"

  /** Idempotent (KEEP policy): safe to call from every ensure(). */
  fun schedule(ctx: Context) {
    try {
      val req = PeriodicWorkRequestBuilder<OverlayCardWatchdogWorker>(15, TimeUnit.MINUTES).build()
      WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, req)
    } catch (e: Throwable) { /* WorkManager unavailable → the alarm + foreground ensures still apply */ }
  }

  fun cancel(ctx: Context) {
    try { WorkManager.getInstance(ctx).cancelUniqueWork(NAME) } catch (e: Throwable) { }
  }
}
