package expo.modules.overlaycards

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// JS-facing API for the daily overlay cards. All heavy lifting lives in the
// static objects (OverlayCardStore / Scheduler / WindowController) because the
// alarm path runs without any module instance — this class is only the bridge.
class OverlayCardsModule : Module() {
  private val ctx: Context?
    get() = try { appContext.reactContext?.applicationContext } catch (e: Throwable) { null }

  override fun definition() = ModuleDefinition {
    Name("ExpoOverlayCards")

    // "Appear on top" — granted on a Settings page, never via a runtime dialog.
    Function("canDrawOverlays") {
      val c = ctx ?: return@Function false
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Settings.canDrawOverlays(c) else true
      } catch (e: Throwable) { false }
    }

    Function("openOverlaySettings") {
      val c = ctx ?: return@Function false
      try {
        c.startActivity(
          Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${c.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        true
      } catch (e: Throwable) { false }
    }

    // Persist today's pre-localized content + (re)arm the two daily alarms.
    // Validation happens inside writeConfig — a bad payload leaves the previous
    // config serving rather than half-applying.
    Function("configure") { json: String ->
      val c = ctx ?: return@Function false
      try {
        OverlayCardStore.writeConfig(c, json)
        // The unlock listener rides the config: ensure() self-checks cards +
        // overlay permission, so calling it on every configure also picks up
        // a permission granted after the switch was flipped (Sync re-runs on
        // each foreground).
        OverlayCardService.ensure(c)
        true
      } catch (e: Throwable) { false }
    }

    // One more heartbeat for the unlock listener, from JS: the Notifee
    // background handler calls it when a reminder is DELIVERED with the app
    // dead (a moment the OS has just proven it will wake us for).
    Function("ensureService") {
      val c = ctx ?: return@Function false
      OverlayCardService.ensure(c)
      true
    }

    // ── Keep-alive helpers for the sheet (owner 2026-09-16) ─────────────────
    // Battery optimisation exemption: 1 = exempt ("no restrictions"), 0 = not,
    // -1 = unknown. Reading needs no permission; GRANTING goes through the
    // system list (ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS), the Play-safe
    // route that needs no REQUEST_IGNORE_BATTERY_OPTIMIZATIONS permission.
    Function("isIgnoringBatteryOptimizations") {
      val c = ctx ?: return@Function -1
      try {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function 1
        val pm = c.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return@Function -1
        if (pm.isIgnoringBatteryOptimizations(c.packageName)) 1 else 0
      } catch (e: Throwable) { -1 }
    }

    Function("openBatteryOptimizationList") {
      val c = ctx ?: return@Function false
      try {
        c.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
      } catch (e: Throwable) { false }
    }

    // MIUI/HyperOS "Autostart": without it Xiaomi drops our BOOT_COMPLETED and
    // background service starts, so nothing restarts the unlock listener after
    // a reboot or a kill. The state is not readable; the sheet shows the step
    // as "Check". Falls back to the app-details page on other MIUI versions.
    Function("openMiuiAutostart") {
      val c = ctx ?: return@Function false
      try {
        c.startActivity(
          Intent()
            .setClassName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        true
      } catch (e: Throwable) {
        try {
          c.startActivity(
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${c.packageName}"))
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
          )
          true
        } catch (e2: Throwable) { false }
      }
    }

    Function("cancelAll") {
      val c = ctx ?: return@Function false
      try {
        OverlayCardStore.clearConfig(c)
        OverlayCardService.stop(c)
        OverlayCardWindowController.dismiss()
        true
      } catch (e: Throwable) { false }
    }

    // ── Boot greeting (owner 2026-09-23) ─────────────────────────────────────
    // Today's verse, mirrored so the boot / update receivers can post it from
    // a cold process (BootGreeting). Independent of the overlay-card switch.
    Function("setBootGreeting") { json: String ->
      val c = ctx ?: return@Function false
      try { BootGreeting.store(c, json); true } catch (e: Throwable) { false }
    }

    Function("clearBootGreeting") {
      val c = ctx ?: return@Function false
      try { BootGreeting.clear(c); true } catch (e: Throwable) { false }
    }

    // ── Full-screen reminder (owner 2026-09-23) ──────────────────────────────
    // Android 14+ gates fullScreenIntent behind a per-app toggle: 1 = allowed,
    // 0 = denied, -1 = unknown. Below 14 the manifest permission is enough.
    Function("canUseFullScreenIntent") {
      val c = ctx ?: return@Function -1
      try {
        if (Build.VERSION.SDK_INT < 34) return@Function 1
        val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return@Function -1
        if (nm.canUseFullScreenIntent()) 1 else 0
      } catch (e: Throwable) { -1 }
    }

    Function("openFullScreenIntentSettings") {
      val c = ctx ?: return@Function false
      try {
        val i = if (Build.VERSION.SDK_INT >= 34)
          Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${c.packageName}"))
        else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${c.packageName}"))
        c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
      } catch (e: Throwable) {
        try {
          c.startActivity(
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${c.packageName}"))
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
          )
          true
        } catch (e2: Throwable) { false }
      }
    }

    // Show the full-screen reminder right now (dev/demo; needs a configured
    // verse card in the store).
    Function("previewFullScreenReminder") { slot: String ->
      val c = ctx ?: return@Function false
      FullScreenReminderActivity.preview(c, slot)
    }

    // ── MIUI extras ──────────────────────────────────────────────────────────
    // Xiaomi/Redmi/POCO additionally gate overlays shown from the background
    // behind their own "Display pop-up windows while running in the background"
    // permission (MIUI permission editor, not an Android one). Owner 2026-08-16:
    // ask for it. The JS side decides WHEN (device check + funnel); these two
    // just open the page and best-effort read the state.

    // MIUI's per-app permission editor. Two known activity names across MIUI
    // versions; falls back to the app-details page rather than failing.
    Function("openMiuiPermissionEditor") {
      val c = ctx ?: return@Function false
      val attempts = listOf(
        "com.miui.securitycenter" to "com.miui.permcenter.permissions.PermissionsEditorActivity",
        "com.miui.securitycenter" to "com.miui.permcenter.permissions.AppPermissionsEditorActivity",
      )
      var opened = false
      for ((pkg, cls) in attempts) {
        if (opened) break
        try {
          c.startActivity(
            Intent("miui.intent.action.APP_PERM_EDITOR")
              .setClassName(pkg, cls)
              .putExtra("extra_pkgname", c.packageName)
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
          )
          opened = true
        } catch (e: Throwable) { /* try the next known activity */ }
      }
      if (!opened) {
        try {
          c.startActivity(
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${c.packageName}"))
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
          )
          opened = true
        } catch (e: Throwable) { }
      }
      opened
    }

    // MIUI "background pop-up" state via AppOps op 10021 (MIUI-private), read
    // reflectively. 1 = allowed, 0 = denied, -1 = unknown (non-MIUI, blocked
    // reflection, anything) — callers must treat -1 as "show the step".
    Function("miuiBackgroundPopupAllowed") {
      val c = ctx ?: return@Function -1
      try {
        val ops = c.getSystemService(Context.APP_OPS_SERVICE) ?: return@Function -1
        val m = ops.javaClass.getMethod(
          "checkOpNoThrow",
          Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, String::class.java,
        )
        val mode = m.invoke(ops, 10021, android.os.Process.myUid(), c.packageName) as Int
        if (mode == 0) 1 else 0     // AppOpsManager.MODE_ALLOWED == 0
      } catch (e: Throwable) { -1 }
    }

    // Milliseconds since a card was last tapped, -1 if never. Read by the ad
    // layer at hot-start-decision time — an entry that BEGAN on a devotional
    // card must not open with an interstitial.
    Function("msSinceLastOverlayTap") {
      val c = ctx ?: return@Function -1.0
      try { OverlayCardStore.msSinceTap(c) } catch (e: Throwable) { -1.0 }
    }

    // Restarts the mount-race guard (MountRaceGuard.kt) made since the last
    // call — JS reads this once at boot and reports it to analytics, so the
    // count sits next to js_fatal_recovered instead of vanishing.
    Function("takeMountRaceRecoveries") {
      val c = ctx ?: return@Function 0
      try { MountRaceGuard.takeRecoveries(c) } catch (e: Throwable) { 0 }
    }

    // Take the card down without engaging it — the app coming to the FOREGROUND
    // calls this so a system window never sits over our own UI (it re-shows on
    // a later unlock; engagement semantics untouched).
    Function("dismissCard") {
      OverlayCardWindowController.dismiss()
      true
    }

    // Analytics queued by the cold receiver path, JSON array — the app drains
    // this on foreground and feeds logEvent().
    Function("drainEvents") {
      val c = ctx ?: return@Function "[]"
      try { OverlayCardStore.drainEvents(c) } catch (e: Throwable) { "[]" }
    }

    // Show one card immediately, bypassing schedule + shown-today guards (but
    // not the permission). Drives the dev preview and lets the owner demo it.
    Function("preview") { slot: String ->
      val c = ctx ?: return@Function false
      val allowed = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Settings.canDrawOverlays(c) else true
      } catch (e: Throwable) { false }
      if (!allowed) return@Function false
      val card = OverlayCardStore.cardForSlot(c, slot) ?: return@Function false
      OverlayCardWindowController.show(c, card)
      true
    }

    // A JS reload or Activity teardown must not strand a card mid-animation;
    // the scheduled path re-creates its own windows without any module alive.
    OnDestroy { OverlayCardWindowController.dismiss() }
  }
}
