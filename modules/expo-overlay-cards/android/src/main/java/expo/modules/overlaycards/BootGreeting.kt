package expo.modules.overlaycards

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import org.json.JSONObject
import java.util.Calendar

// "开机即提醒" (owner 2026-09-23): AlarmManager forgets every reminder on
// power-off and Notifee only re-arms the FUTURE ones after boot, so the tray
// was empty for up to two hours after a restart. This posts today's verse the
// moment BOOT_COMPLETED (or MY_PACKAGE_REPLACED) reaches us — pure native, the
// content mirrored ahead of time by JS (OverlayCardsSync → setBootGreeting):
//   { "channelId", "channelName", "deepLink",
//     "morning": { "title", "body", "imagePath" }, "evening": { … } }
// Never throws: a greeting is not worth a crash in a receiver.
object BootGreeting {
  private const val KEY = "boot_greeting"
  private const val NOTIF_ID = 1010
  private const val TIMEOUT_MS = 3 * 60 * 60 * 1000L

  fun store(ctx: Context, json: String) {
    OverlayCardStore.prefs(ctx).edit().putString(KEY, json).apply()
  }

  fun clear(ctx: Context) {
    OverlayCardStore.prefs(ctx).edit().remove(KEY).apply()
  }

  fun post(ctx: Context, reason: String) {
    try {
      val raw = OverlayCardStore.prefs(ctx).getString(KEY, null) ?: return
      val root = JSONObject(raw)
      val am = Calendar.getInstance().get(Calendar.HOUR_OF_DAY) < 16
      val seg = root.optJSONObject(if (am) "morning" else "evening")
        ?: root.optJSONObject(if (am) "evening" else "morning")
        ?: return
      val title = seg.optString("title", "")
      val body = seg.optString("body", "")
      if (title.isEmpty() && body.isEmpty()) return
      if (Build.VERSION.SDK_INT >= 33 &&
        ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
      ) return
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return

      val channelId = root.optString("channelId", "her-bible.daily.rich")
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(channelId) == null) {
        // Normally Notifee has created it long before; this only covers a
        // reboot that beats the first app open after an update.
        nm.createNotificationChannel(
          NotificationChannel(channelId, root.optString("channelName", "Her Bible"), NotificationManager.IMPORTANCE_HIGH),
        )
      }

      val smallIcon = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName)
        .takeIf { it != 0 } ?: ctx.applicationInfo.icon
      val link = root.optString("deepLink", "herbible://verse-of-day?src=boot")
      val tap = PendingIntent.getActivity(
        ctx, NOTIF_ID,
        Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(ctx.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )

      val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(ctx, channelId)
      else @Suppress("DEPRECATION") Notification.Builder(ctx).setPriority(Notification.PRIORITY_HIGH)
      b.setSmallIcon(smallIcon)
        .setContentTitle(title)
        .setContentText(body)
        .setAutoCancel(true)
        .setContentIntent(tap)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .setColor(0xFFE63F69.toInt())
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) b.setTimeoutAfter(TIMEOUT_MS)

      val bmp: Bitmap? = OverlayCardWindowController.decodeSampled(seg.optString("imagePath", ""), 1024)
      if (bmp != null) {
        b.setLargeIcon(bmp)
        b.setStyle(Notification.BigPictureStyle().bigPicture(bmp).setSummaryText(body))
      } else {
        b.setStyle(Notification.BigTextStyle().bigText(body))
      }
      nm.notify(NOTIF_ID, b.build())
      OverlayCardStore.queueEvent(ctx, "boot_greeting_shown", mapOf("reason" to reason))
    } catch (e: Throwable) { /* see header */ }
  }
}
