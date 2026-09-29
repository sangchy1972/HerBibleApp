package expo.modules.overlaycards

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import com.facebook.react.bridge.ReactContext
import expo.modules.core.interfaces.ReactNativeHostHandler
import java.lang.reflect.Proxy

// The mount-race guard (2026-09-29).
//
// React Native's Android renderer (Fabric) sometimes asks to insert a view
// whose native ViewState no longer exists — `RetryableMountingLayerException:
// Unable to find viewState for tag N` out of `SurfaceMountingManager.addViewAt`.
// It is an internal race in the prebuilt renderer (this app cannot patch the
// AAR), it strikes low-end devices in the first minute of a brand-new user's
// session (Crashlytics: 45 users / 30 days across every version; `last_screen`
// prayer 78 %, the 1.7.0 samples all inside the first-run home tour), and the
// exception is not on Fabric's "ignorable" list, so RN rethrows it and the
// process dies with the system's "keeps stopping" dialog.
//
// Expo routes an instance exception to every ReactNativeHostHandler BEFORE it
// destroys the host (ExpoReactHostFactory.handleInstanceException) — and with
// no handler registered it simply rethrows, which is the crash. This handler
// takes exactly that one exception family and turns the crash into a restart:
// record it to Crashlytics as a NON-FATAL (with a custom key, so the count is
// never hidden), count it for JS to report to analytics at the next boot, and
// relaunch the launch activity. The host is being destroyed underneath us; a
// fresh MainActivity starts a new surface, and ReactHostImpl waits for the
// destroy to finish before it creates the new instance. She sees the loading
// screen again for a few seconds instead of losing the app.
//
// Everything else is rethrown untouched — a real bug must still crash loudly
// and reach Crashlytics as a fatal. And the restart has a budget: a third
// mount race inside ten minutes is a loop, and a loop must fail honestly.
//
// Also: Fabric's SOFT exceptions (the ones RN only logs — a missing view for a
// remove, a delete of an unknown tag) are the breadcrumbs that explain the
// fatal one. With a listener registered RN hands them to us instead of logcat;
// they go to Crashlytics' log stream, capped per session.
// `app` is the Application itself, handed over during ITS OWN CONSTRUCTION
// (see OverlayCardsPackage): the constructor stores it and touches nothing —
// no applicationContext, no preferences, no package manager — until a
// callback, by which time the Application is attached and every Context
// call is safe.
class MountRaceGuard(private val app: Context) : ReactNativeHostHandler {

  override fun onDidCreateReactInstance(useDeveloperSupport: Boolean, reactContext: ReactContext) {
    if (useDeveloperSupport) return
    installBreadcrumbs()
  }

  override fun onReactInstanceException(useDeveloperSupport: Boolean, exception: Exception) {
    // Dev builds keep the red box; anything that is not the mount race keeps
    // its crash.
    if (useDeveloperSupport || !isMountRace(exception)) throw exception
    if (!takeBudget()) {
      CrashReport.key(KEY_LOOP, "1")
      throw exception
    }
    Log.e(TAG, "mount race caught — recording and relaunching", exception)
    CrashReport.key(KEY_RECOVERED, "1")
    CrashReport.record(exception)
    bumpRecoveries(app)
    // Posted, not inline: ReactHostImpl destroys the host right after this
    // returns, and the new activity's surface start must queue BEHIND that
    // destroy (it does — waitThenCallGetOrCreateReactInstanceTask waits on
    // destroyTask), so the relaunch goes out on the next main-thread turn.
    Handler(Looper.getMainLooper()).post { relaunch(app) }
  }

  companion object {
    private const val TAG = "MountRaceGuard"
    private const val PREFS = "her_bible_mount_race"
    private const val KEY_COUNT = "recoveries"
    private const val KEY_RECOVERED = "mount_race_recovered"
    private const val KEY_LOOP = "mount_race_loop"
    private const val BUDGET = 2
    private const val WINDOW_MS = 10 * 60 * 1000L
    private const val BREADCRUMB_CAP = 40
    private val recoveries = ArrayList<Long>()
    @Volatile private var breadcrumbsInstalled = false
    private var breadcrumbs = 0

    /** The one family this guard owns: Fabric's missing-ViewState mount failure,
     *  anywhere in the cause chain. */
    fun isMountRace(e: Throwable): Boolean {
      var cause: Throwable? = e
      var depth = 0
      while (cause != null && depth < 8) {
        if (cause.javaClass.name == "com.facebook.react.bridge.RetryableMountingLayerException") return true
        if ((cause.message ?: "").contains("Unable to find viewState for tag")) return true
        cause = cause.cause
        depth += 1
      }
      return false
    }

    private fun takeBudget(): Boolean {
      synchronized(recoveries) {
        val now = SystemClock.elapsedRealtime()
        recoveries.removeAll { now - it > WINDOW_MS }
        if (recoveries.size >= BUDGET) return false
        recoveries.add(now)
        return true
      }
    }

    private fun relaunch(app: Context) {
      try {
        val intent = app.packageManager.getLaunchIntentForPackage(app.packageName) ?: return
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        app.startActivity(intent)
      } catch (e: Throwable) {
        Log.e(TAG, "relaunch failed", e)
      }
    }

    // ReactSoftExceptionLogger is `internal` to React Native's Kotlin module
    // (0.81), so the listener is attached through reflection: the object's
    // @JvmStatic addListener and its nested fun-interface are plain public
    // JVM members. Best effort — a renamed API just means no breadcrumbs.
    private fun installBreadcrumbs() {
      if (breadcrumbsInstalled) return
      breadcrumbsInstalled = true
      try {
        val logger = Class.forName("com.facebook.react.bridge.ReactSoftExceptionLogger")
        val listenerCls = Class.forName("com.facebook.react.bridge.ReactSoftExceptionLogger\$ReactSoftExceptionListener")
        val listener = Proxy.newProxyInstance(listenerCls.classLoader, arrayOf(listenerCls)) { _, method, args ->
          if (method.name == "logSoftException" && args != null && args.size == 2) {
            val category = args[0] as? String ?: "?"
            val cause = args[1] as? Throwable
            val line = "soft[" + category + "] " + (cause?.javaClass?.simpleName ?: "?") + ": " + (cause?.message ?: "").take(180)
            Log.w(TAG, line)
            if (breadcrumbs < BREADCRUMB_CAP) {
              breadcrumbs += 1
              CrashReport.log(line)
            }
            null
          } else if (method.name == "hashCode") {
            System.identityHashCode(this)
          } else if (method.name == "equals") {
            args != null && args.size == 1 && args[0] === this
          } else if (method.name == "toString") {
            "MountRaceGuard.breadcrumbs"
          } else {
            null
          }
        }
        logger.getMethod("addListener", listenerCls).invoke(null, listener)
      } catch (e: Throwable) { /* no listener API → logcat only */ }
    }

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    // commit(), not apply(): the activity is about to be torn down.
    private fun bumpRecoveries(ctx: Context) {
      try {
        val p = prefs(ctx)
        p.edit().putInt(KEY_COUNT, p.getInt(KEY_COUNT, 0) + 1).commit()
      } catch (e: Throwable) { /* the analytics count is best effort */ }
    }

    /** Recoveries since the last call; JS reports them at boot. */
    fun takeRecoveries(ctx: Context): Int {
      val p = prefs(ctx)
      val n = p.getInt(KEY_COUNT, 0)
      if (n != 0) p.edit().putInt(KEY_COUNT, 0).apply()
      return n
    }
  }
}

// Firebase Crashlytics through reflection: the app ships it (through
// @react-native-firebase/crashlytics), this module must not depend on it.
internal object CrashReport {
  private val instance: Any? by lazy {
    try {
      val cls = Class.forName("com.google.firebase.crashlytics.FirebaseCrashlytics")
      cls.getMethod("getInstance").invoke(null)
    } catch (e: Throwable) { null }
  }

  fun record(t: Throwable) {
    try { instance?.let { it.javaClass.getMethod("recordException", Throwable::class.java).invoke(it, t) } } catch (e: Throwable) { }
  }

  fun key(k: String, v: String) {
    try { instance?.let { it.javaClass.getMethod("setCustomKey", String::class.java, String::class.java).invoke(it, k, v) } } catch (e: Throwable) { }
  }

  fun log(line: String) {
    try { instance?.let { it.javaClass.getMethod("log", String::class.java).invoke(it, line) } } catch (e: Throwable) { }
  }
}
