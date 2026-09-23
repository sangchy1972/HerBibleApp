package expo.modules.overlaycards

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import java.util.Calendar

// The "call-style" reminder (owner 2026-09-23: "全屏弹出要"). Notifee attaches
// this Activity to the four fixed daily reminders as their fullScreenIntent;
// when one lands on a LOCKED or idle phone Android launches it over the
// keyguard with the screen turned on, so the verse fills the screen the way
// an incoming call would. On an unlocked, in-use phone the OS shows the
// heads-up banner instead and never starts this Activity.
//
// Same physics as the overlay card: the process may be cold, so nothing here
// touches React or expo machinery — the content is the pre-mirrored verse
// card from OverlayCardStore (JS writes it ahead of time), the art is the
// cached local file. Android 14+ shows this only after the user grants
// "Full-screen notifications" (NotificationManager.canUseFullScreenIntent);
// the Notifications screen carries the banner that opens that page.
class FullScreenReminderActivity : Activity() {
  private val main = Handler(Looper.getMainLooper())
  private var autoFinish: Runnable? = null
  private var card: OverlayCard? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        setShowWhenLocked(true)
        setTurnScreenOn(true)
      } else {
        @Suppress("DEPRECATION")
        window.addFlags(
          WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
        )
      }
      window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    } catch (e: Throwable) { /* the card still shows; the lock screen just stays */ }

    val ctx = applicationContext
    val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
    val wanted = intent?.getStringExtra("slot")?.takeIf { it == "morning" || it == "evening" }
      ?: if (hour < 16) "morning" else "evening"
    val other = if (wanted == "morning") "evening" else "morning"
    // The overlay card when she has "Appear on top", else the boot-greeting
    // mirror every reminders-on reader has (BootGreeting.cardFor) — without
    // this fallback the Activity would light the screen and finish empty for
    // most readers (crash review 2026-09-23).
    val picked = OverlayCardStore.cardForSlot(ctx, wanted)?.takeIf { it.kind == "verse" }
      ?: BootGreeting.cardFor(ctx, wanted)
      ?: OverlayCardStore.cardForSlot(ctx, other)?.takeIf { it.kind == "verse" }
      ?: BootGreeting.cardFor(ctx, other)
    if (picked == null) { finish(); return }
    card = picked

    // Paint the frame immediately (gradient), decode the art off-main, then
    // swap it in — the same discipline as the overlay card's show().
    val screenW = resources.displayMetrics.widthPixels
    val art = ImageView(this)
    setContentView(build(picked, art))
    Thread {
      val bmp = OverlayCardWindowController.decodeSampled(picked.imagePath, screenW)
      if (bmp != null) main.post { try { if (!isFinishing) art.setImageBitmap(bmp) } catch (e: Throwable) { } }
    }.start()

    OverlayCardStore.queueEvent(ctx, "fullscreen_reminder_shown", mapOf("slot" to picked.slot))
    val r = Runnable { if (!isFinishing) finish() }
    autoFinish = r
    main.postDelayed(r, AUTO_FINISH_MS)
  }

  override fun onStop() {
    super.onStop()
    // Home, another app, the screen going off again: nothing lingers.
    if (!isFinishing) finish()
  }

  override fun onDestroy() {
    autoFinish?.let { main.removeCallbacks(it) }
    autoFinish = null
    super.onDestroy()
  }

  // ── Actions ─────────────────────────────────────────────────────────────
  private fun open() {
    val c = card ?: run { finish(); return }
    val ctx = applicationContext
    OverlayCardStore.queueEvent(ctx, "fullscreen_reminder_tap", mapOf("slot" to c.slot))
    OverlayCardStore.stampTap(ctx)   // no hot-start interstitial on an entry she chose
    val link = c.deepLink.replace("src=overlay", "src=fullscreen")
    val km = try { getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager } catch (e: Throwable) { null }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && km?.isKeyguardLocked == true) {
      km.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
        override fun onDismissSucceeded() { launch(link) }
        override fun onDismissError() { launch(link) }
        override fun onDismissCancelled() { finish() }
      })
    } else {
      launch(link)
    }
  }

  private fun launch(link: String) {
    try {
      startActivity(
        Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    } catch (e: Throwable) {
      try {
        packageManager.getLaunchIntentForPackage(packageName)?.let {
          it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          startActivity(it)
        }
      } catch (e2: Throwable) { /* stay where we are */ }
    }
    finish()
  }

  private fun dismiss() {
    card?.let { OverlayCardStore.queueEvent(applicationContext, "fullscreen_reminder_dismiss", mapOf("slot" to it.slot)) }
    finish()
  }

  // ── View building (framework widgets only) ──────────────────────────────
  private fun dp(v: Float): Int =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics).toInt()

  private fun pill(color: Int, radiusPx: Float) = GradientDrawable().apply {
    cornerRadius = radiusPx
    setColor(color)
  }

  private fun build(c: OverlayCard, art: ImageView): View {
    val root = FrameLayout(this)
    root.setBackgroundColor(Color.BLACK)

    // Art (or the dusk-rose wash the overlay card also falls back to).
    art.scaleType = ImageView.ScaleType.CENTER_CROP
    art.setImageDrawable(GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(0xFFD98BA3.toInt(), 0xFF8C5E77.toInt())))
    root.addView(art, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

    val scrim = View(this)
    scrim.background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0x73000000, 0xB8000000.toInt()))
    root.addView(scrim, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

    // Header: our icon + name on the left, ✕ on the right.
    val header = LinearLayout(this)
    header.orientation = LinearLayout.HORIZONTAL
    header.gravity = Gravity.CENTER_VERTICAL
    header.setPadding(dp(20f), dp(52f), dp(16f), 0)
    val icon = ImageView(this)
    try { icon.setImageDrawable(packageManager.getApplicationIcon(packageName)) } catch (e: Throwable) { }
    header.addView(icon, LinearLayout.LayoutParams(dp(28f), dp(28f)))
    val name = TextView(this)
    name.text = OverlayCardStore.appName(applicationContext)
    name.setTextColor(Color.WHITE)
    name.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
    name.typeface = Typeface.DEFAULT_BOLD
    val nameLp = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
    nameLp.leftMargin = dp(10f)
    header.addView(name, nameLp)
    val close = TextView(this)
    close.text = "✕"
    close.setTextColor(Color.WHITE)
    close.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
    close.gravity = Gravity.CENTER
    close.background = pill(0x33FFFFFF, dp(22f).toFloat())
    close.setOnClickListener { dismiss() }
    header.addView(close, LinearLayout.LayoutParams(dp(44f), dp(44f)))
    root.addView(header, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP))

    // The verse, centred, with its reference under it.
    val col = LinearLayout(this)
    col.orientation = LinearLayout.VERTICAL
    col.gravity = Gravity.CENTER_HORIZONTAL
    col.setPadding(dp(28f), dp(110f), dp(28f), dp(150f))
    val verse = TextView(this)
    verse.text = c.verseText
    verse.setTextColor(Color.WHITE)
    verse.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26f)
    verse.typeface = Typeface.SERIF
    verse.gravity = Gravity.CENTER
    verse.maxLines = 9
    verse.ellipsize = android.text.TextUtils.TruncateAt.END
    verse.setLineSpacing(0f, 1.22f)
    verse.setShadowLayer(8f, 0f, 1f, 0x99000000.toInt())
    col.addView(verse, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    val ref = TextView(this)
    ref.text = c.verseRef
    ref.setTextColor(0xE6FFFFFF.toInt())
    ref.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
    ref.typeface = Typeface.create(Typeface.SERIF, Typeface.ITALIC)
    ref.setShadowLayer(6f, 0f, 1f, 0x99000000.toInt())
    val refLp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    refLp.topMargin = dp(14f)
    col.addView(ref, refLp)
    col.setOnClickListener { open() }
    root.addView(col, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER))

    // The rose pill — the same Amen the overlay card carries.
    val cta = TextView(this)
    cta.text = "${c.ctaLabel}  ›"
    cta.setTextColor(Color.WHITE)
    cta.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
    cta.typeface = Typeface.DEFAULT_BOLD
    cta.gravity = Gravity.CENTER
    cta.background = pill(0xFFE63F69.toInt(), dp(26f).toFloat())
    cta.setOnClickListener { open() }
    val ctaLp = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52f), Gravity.BOTTOM)
    ctaLp.leftMargin = dp(32f); ctaLp.rightMargin = dp(32f); ctaLp.bottomMargin = dp(64f)
    root.addView(cta, ctaLp)
    return root
  }

  companion object {
    private const val AUTO_FINISH_MS = 45_000L
    const val CLASS_NAME = "expo.modules.overlaycards.FullScreenReminderActivity"

    /** Dev/demo: show the reminder now (bypasses the notification). */
    fun preview(ctx: Context, slot: String): Boolean = try {
      ctx.startActivity(
        Intent(ctx, FullScreenReminderActivity::class.java)
          .putExtra("slot", slot)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
      true
    } catch (e: Throwable) { false }
  }
}
