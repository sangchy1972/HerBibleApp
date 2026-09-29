package expo.modules.overlaycards

import android.content.Context
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactNativeHostHandler

// Autolinked by name (expo-modules-autolinking picks up every *Package.kt that
// imports expo.modules.core.interfaces.Package). Its one job is to hand the
// mount-race guard to Expo's ReactNativeHostWrapper, which calls every
// registered handler on a React instance exception before the host dies —
// see MountRaceGuard.kt.
//
// CALLED INSIDE MainApplication's CONSTRUCTOR. ReactNativeHostWrapper is a
// field initializer of the Application, and ReactNativeHostWrapperBase
// collects `createReactNativeHostHandlers(application)` while constructing —
// before attachBaseContext has run. The Application is therefore a
// ContextWrapper around NULL here: any Context method on it
// (applicationContext, packageManager, getSharedPreferences, resources)
// throws NullPointerException and the app never starts (Play pre-launch
// report on 1.7.3 vc51, 2026-09-29 — "Unable to instantiate application").
// Store the reference, touch nothing, resolve everything at use time.
class OverlayCardsPackage : Package {
  override fun createReactNativeHostHandlers(context: Context): List<ReactNativeHostHandler> =
    listOf(MountRaceGuard(context))
}
