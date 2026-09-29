package expo.modules.overlaycards

import android.content.Context
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactNativeHostHandler

// Autolinked by name (expo-modules-autolinking picks up every *Package.kt that
// imports expo.modules.core.interfaces.Package). Its one job is to hand the
// mount-race guard to Expo's ReactNativeHostWrapper, which calls every
// registered handler on a React instance exception before the host dies —
// see MountRaceGuard.kt.
class OverlayCardsPackage : Package {
  override fun createReactNativeHostHandlers(context: Context): List<ReactNativeHostHandler> =
    listOf(MountRaceGuard(context.applicationContext))
}
