// Adds Notifee's bundled local maven repo AND a deterministic build-time patched
// `app.notifee:core:202108261755` artifact to the ROOT `android/build.gradle`.
//
// Why this exists:
// 1. `@notifee/react-native` ships its prebuilt `app.notifee:core:202108261754`
//    AAR inside `node_modules/@notifee/react-native/android/libs` (not on Maven
//    Central / Google). On Gradle 8.14 / AGP 8 (Expo SDK 54), Notifee's own
//    subproject `rootProject.allprojects` injection runs too late unless the
//    repo is declared in the root `android/build.gradle`.
// 2. Disassembling `core-202108261754.aar` exposed two fatal bugs inside the
//    closed-source AAR causing live Play Console & Crashlytics crashes on 1.10.2:
//    - Play #1 Crash 2f780611 / #6 b4b4ca57 / Crashlytics 85c581ed
//      (`SIGABRT: Error, cannot access an invalid/free'd bitmap here!`):
//      `n.o.t.i.f.e.e.r$a` extends Fresco `BaseBitmapDataSubscriber` and passes
//      the transient `Bitmap` directly to `SettableFuture.set(bitmap)` without
//      copying it. As soon as `onNewResultImpl` returns, Fresco's `finally`
//      closes `CloseableReference` and frees the native `Bitmap` while Notifee's
//      worker thread is still calling `IconCompat.createWithBitmap` /
//      `Bitmap.copy` / `BigPictureStyle.reduceImageSizes`.
//      Fix: Deep-copy (and cap >1024px images) synchronously inside
//      `r$a.onNewResultImpl` while Fresco's `CloseableReference` is still live.
//    - Play #5 Crash f173d0b1 / Crashlytics 1ae21884 (`BadParcelableException`
//      in `NotificationModel.c`):
//      Notifee persists raw `Parcel.marshall()` blobs in Room SQLite
//      (`notifee_core_database`). Across Android OS OTA upgrades (e.g. Android
//      16 -> 17), `Parcel` binary layout changes; `n.o.t.i.f.e.e.p.a(byte[])`
//      returns a lazy `Bundle` that throws uncaught `BadParcelableException` on
//      background executor threads.
//      Fix: (a) `p.a(byte[])` eagerly unparcels (`bundle.isEmpty()`) inside
//      `try / catch (Throwable)` and returns a safe skip-sentinel `Bundle`
//      (`type = -1`, `android = Bundle()`) on corruption; (b) `n.o.t.i.f.e.e.f`
//      (`InitProvider.onCreate`, before Room opens) detects OS `SDK_INT` /
//      `FINGERPRINT` upgrades and deletes stale `notifee_core_database`.
//
// Since `/android` is CNG-generated and gitignored, this config plugin injects
// a self-contained JDK `ToolProvider` patcher into root `android/build.gradle`
// that builds `$rootDir/.notifee-patched-m2` (`202108261755`) before Gradle
// resolves `app.notifee:core:+`.
const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = 'withNotifeeMavenRepo';
const PATCHED_VERSION = '202108261755';

const PATCH_SOURCES = {
  // Compile-only stubs for external Android / Fresco / Guava signatures used by
  // `f`, `p`, and `r$a`. Never packaged into `classes.jar`.
  stubs: {
    'android/content/Context.java': `package android.content;
public abstract class Context {
  public abstract SharedPreferences getSharedPreferences(String name, int mode);
  public abstract boolean deleteDatabase(String name);
}
`,
    'android/content/SharedPreferences.java': `package android.content;
public interface SharedPreferences {
  interface Editor {
    Editor putString(String key, String value);
    void apply();
  }
  String getString(String key, String defValue);
  Editor edit();
}
`,
    'android/os/Build.java': `package android.os;
public class Build {
  public static String FINGERPRINT;
  public static class VERSION {
    public static int SDK_INT;
  }
}
`,
    'android/os/Bundle.java': `package android.os;
public final class Bundle {
  public Bundle() {}
  public boolean isEmpty() { return true; }
  public void putInt(String key, int value) {}
  public void putBundle(String key, Bundle value) {}
}
`,
    'android/os/Parcel.java': `package android.os;
public final class Parcel {
  public static Parcel obtain() { return null; }
  public void writeBundle(Bundle val) {}
  public byte[] marshall() { return null; }
  public void unmarshall(byte[] data, int offset, int length) {}
  public void setDataPosition(int pos) {}
  public Bundle readBundle(ClassLoader loader) { return null; }
  public void recycle() {}
}
`,
    'android/graphics/Bitmap.java': `package android.graphics;
public final class Bitmap {
  public enum Config { ALPHA_8, RGB_565, ARGB_4444, ARGB_8888, RGBA_F16, HARDWARE }
  public boolean isRecycled() { return false; }
  public int getWidth() { return 0; }
  public int getHeight() { return 0; }
  public Config getConfig() { return Config.ARGB_8888; }
  public Bitmap copy(Config config, boolean isMutable) { return null; }
  public static Bitmap createScaledBitmap(Bitmap src, int dstWidth, int dstHeight, boolean filter) { return null; }
}
`,
    'com/google/common/util/concurrent/SettableFuture.java': `package com.google.common.util.concurrent;
public final class SettableFuture<V> {
  public boolean set(V value) { return false; }
}
`,
    'com/facebook/common/references/CloseableReference.java': `package com.facebook.common.references;
public abstract class CloseableReference<T> {}
`,
    'com/facebook/imagepipeline/image/CloseableImage.java': `package com.facebook.imagepipeline.image;
public abstract class CloseableImage {}
`,
    'com/facebook/datasource/DataSource.java': `package com.facebook.datasource;
public interface DataSource<T> {
  Throwable getFailureCause();
}
`,
    'com/facebook/imagepipeline/datasource/BaseBitmapDataSubscriber.java': `package com.facebook.imagepipeline.datasource;
import android.graphics.Bitmap;
import com.facebook.common.references.CloseableReference;
import com.facebook.datasource.DataSource;
import com.facebook.imagepipeline.image.CloseableImage;
public abstract class BaseBitmapDataSubscriber {
  public BaseBitmapDataSubscriber() {}
  protected abstract void onNewResultImpl(Bitmap bitmap);
  protected abstract void onFailureImpl(DataSource<CloseableReference<CloseableImage>> dataSource);
}
`,
  },
  // Replacement classes packaged into `core-202108261755.aar`'s `classes.jar`.
  overrides: {
    'n/o/t/i/f/e/e/f.java': `package n.o.t.i.f.e.e;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import app.notifee.core.Logger;

public class f {
  public static Context a;

  public static void a(Context context) {
    Logger.d("context", "received application context");
    a = context;
    if (context != null) {
      try {
        SharedPreferences prefs = context.getSharedPreferences("herbible_notifee_os_guard", 0);
        String currentFp = Build.VERSION.SDK_INT + "|" + String.valueOf(Build.FINGERPRINT);
        String savedFp = prefs.getString("os_fp", null);
        if (savedFp != null && !savedFp.equals(currentFp)) {
          context.deleteDatabase("notifee_core_database");
        }
        if (!currentFp.equals(savedFp)) {
          prefs.edit().putString("os_fp", currentFp).apply();
        }
      } catch (Throwable ignored) {
      }
    }
  }
}
`,
    'n/o/t/i/f/e/e/p.java': `package n.o.t.i.f.e.e;

import android.os.Bundle;
import android.os.Parcel;

public class p {
  public interface a<T> {
    void a(T t);
  }

  public p() {}

  public static int a(Object obj) {
    if (obj == null) {
      return 0;
    }
    if (obj instanceof Double) {
      return (int) ((Double) obj).doubleValue();
    }
    return ((Integer) obj).intValue();
  }

  public static long b(Object obj) {
    if (obj instanceof Double) {
      return (long) ((Double) obj).doubleValue();
    }
    return ((Long) obj).longValue();
  }

  public static byte[] a(Bundle bundle) {
    Parcel parcel = Parcel.obtain();
    try {
      parcel.writeBundle(bundle);
      return parcel.marshall();
    } finally {
      parcel.recycle();
    }
  }

  public static Bundle a(byte[] bytes) {
    if (bytes == null || bytes.length == 0) {
      return corruptSentinel();
    }
    Parcel parcel = Parcel.obtain();
    try {
      parcel.unmarshall(bytes, 0, bytes.length);
      parcel.setDataPosition(0);
      Bundle bundle = parcel.readBundle(p.class.getClassLoader());
      if (bundle == null) {
        return corruptSentinel();
      }
      // Force eager unmarshalling now so corrupt post-OTA Parcel blobs never
      // throw uncaught BadParcelableException lazily on background threads.
      bundle.isEmpty();
      return bundle;
    } catch (Throwable t) {
      return corruptSentinel();
    } finally {
      parcel.recycle();
    }
  }

  private static Bundle corruptSentinel() {
    Bundle sentinel = new Bundle();
    sentinel.putInt("type", -1);
    sentinel.putBundle("android", new Bundle());
    return sentinel;
  }
}
`,
    'n/o/t/i/f/e/e/r$a.java': `package n.o.t.i.f.e.e;

import android.graphics.Bitmap;
import app.notifee.core.Logger;
import com.facebook.common.references.CloseableReference;
import com.facebook.datasource.DataSource;
import com.facebook.imagepipeline.datasource.BaseBitmapDataSubscriber;
import com.facebook.imagepipeline.image.CloseableImage;
import com.google.common.util.concurrent.SettableFuture;

public class r$a extends BaseBitmapDataSubscriber {
  public final SettableFuture a;
  public final String b;

  public r$a(SettableFuture future, String uri) {
    super();
    this.a = future;
    this.b = uri;
  }

  @Override
  @SuppressWarnings("unchecked")
  public void onNewResultImpl(Bitmap bitmap) {
    if (bitmap == null || bitmap.isRecycled()) {
      this.a.set(null);
      return;
    }
    Bitmap safeCopy = null;
    try {
      int w = bitmap.getWidth();
      int h = bitmap.getHeight();
      if (w > 0 && h > 0) {
        int maxDim = 1024;
        Bitmap.Config cfg = bitmap.getConfig() != null ? bitmap.getConfig() : Bitmap.Config.ARGB_8888;
        if (w > maxDim || h > maxDim) {
          float scale = Math.min((float) maxDim / (float) w, (float) maxDim / (float) h);
          int dstW = Math.max(1, Math.round(w * scale));
          int dstH = Math.max(1, Math.round(h * scale));
          Bitmap scaled = Bitmap.createScaledBitmap(bitmap, dstW, dstH, true);
          safeCopy = (scaled == bitmap) ? bitmap.copy(cfg, false) : scaled;
        } else {
          safeCopy = bitmap.copy(cfg, false);
        }
      }
    } catch (Throwable t) {
      Logger.e("ResourceUtils", "Failed to copy notification bitmap: " + this.b, t);
      safeCopy = null;
    }
    this.a.set(safeCopy);
  }

  @Override
  @SuppressWarnings("unchecked")
  public void onFailureImpl(DataSource<CloseableReference<CloseableImage>> dataSource) {
    Logger.e("ResourceUtils", "Failed to load an image: " + this.b, dataSource.getFailureCause());
    this.a.set(null);
  }
}
`,
  },
};

function toGroovyTripleSingleQuoted(str) {
  return "'''" + str.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'''";
}

function buildGroovyPatchBlock() {
  const writeStubLines = Object.entries(PATCH_SOURCES.stubs)
    .map(([rel, src]) => `      writeJava(stubSrcDir, '${rel}', ${toGroovyTripleSingleQuoted(src)})`)
    .join('\n');
  const writeOverrideLines = Object.entries(PATCH_SOURCES.overrides)
    .map(([rel, src]) => `      writeJava(overrideSrcDir, '${rel}', ${toGroovyTripleSingleQuoted(src)})`)
    .join('\n');

  return `// BEGIN ${MARKER}
def notifeePatchedM2Dir = new File(rootDir, ".notifee-patched-m2")
def notifeePatchedAarFile = new File(notifeePatchedM2Dir, "app/notifee/core/${PATCHED_VERSION}/core-${PATCHED_VERSION}.aar")
if (!notifeePatchedAarFile.exists()) {
  def origAar = new File(rootDir, "../node_modules/@notifee/react-native/android/libs/app/notifee/core/202108261754/core-202108261754.aar")
  if (origAar.exists()) {
    def workDir = new File(rootDir, "build/notifee-core-patch-work")
    try {
      workDir.deleteDir()
      workDir.mkdirs()
      def stubSrcDir = new File(workDir, "stubs-src")
      def stubClassesDir = new File(workDir, "stubs-classes")
      def overrideSrcDir = new File(workDir, "override-src")
      def overrideClassesDir = new File(workDir, "override-classes")
      def extractedAarDir = new File(workDir, "aar")
      [stubSrcDir, stubClassesDir, overrideSrcDir, overrideClassesDir, extractedAarDir].each { it.mkdirs() }

      def unzipFile = { File zipFile, File destDir ->
        new java.util.zip.ZipInputStream(new FileInputStream(zipFile)).withCloseable { zis ->
          def entry
          while ((entry = zis.nextEntry) != null) {
            def out = new File(destDir, entry.name)
            if (entry.isDirectory()) {
              out.mkdirs()
            } else {
              out.parentFile.mkdirs()
              out.withOutputStream { os -> os << zis }
            }
          }
        }
      }
      def zipDir = { File srcDir, File destZip ->
        destZip.parentFile.mkdirs()
        new java.util.zip.ZipOutputStream(new FileOutputStream(destZip)).withCloseable { zos ->
          srcDir.eachFileRecurse(groovy.io.FileType.FILES) { File f ->
            def relPath = srcDir.toPath().relativize(f.toPath()).toString().replace('\\\\', '/')
            zos.putNextEntry(new java.util.zip.ZipEntry(relPath))
            f.withInputStream { is -> zos << is }
            zos.closeEntry()
          }
        }
      }
      def writeJava = { File baseDir, String relPath, String contents ->
        def target = new File(baseDir, relPath)
        target.parentFile.mkdirs()
        target.setText(contents, "UTF-8")
        return target
      }

      unzipFile(origAar, extractedAarDir)
      def origClassesJar = new File(extractedAarDir, "classes.jar")
      def compiler = javax.tools.ToolProvider.getSystemJavaCompiler()
      if (compiler == null) {
        throw new IllegalStateException("JDK system JavaCompiler unavailable")
      }

      def stubFiles = []
${writeStubLines.replace(/^      /gm, '      stubFiles << ')}
      def stubArgs = ["-source", "8", "-target", "8", "-nowarn", "-d", stubClassesDir.absolutePath] + stubFiles.collect { it.absolutePath }
      if (compiler.run(null, null, null, stubArgs as String[]) != 0) {
        throw new IllegalStateException("Failed compiling Notifee patch stubs")
      }

      def overrideFiles = []
${writeOverrideLines.replace(/^      /gm, '      overrideFiles << ')}
      def cp = stubClassesDir.absolutePath + File.pathSeparator + origClassesJar.absolutePath
      def overrideArgs = ["-source", "8", "-target", "8", "-nowarn", "-classpath", cp, "-d", overrideClassesDir.absolutePath] + overrideFiles.collect { it.absolutePath }
      if (compiler.run(null, null, null, overrideArgs as String[]) != 0) {
        throw new IllegalStateException("Failed compiling Notifee patch overrides")
      }

      def extractedClassesDir = new File(workDir, "classes")
      extractedClassesDir.mkdirs()
      unzipFile(origClassesJar, extractedClassesDir)
      overrideClassesDir.eachFileRecurse(groovy.io.FileType.FILES) { File cls ->
        def rel = overrideClassesDir.toPath().relativize(cls.toPath()).toString()
        def dest = new File(extractedClassesDir, rel)
        dest.parentFile.mkdirs()
        dest.bytes = cls.bytes
      }
      origClassesJar.delete()
      zipDir(extractedClassesDir, origClassesJar)
      zipDir(extractedAarDir, notifeePatchedAarFile)

      def pomFile = new File(notifeePatchedAarFile.parentFile, "core-${PATCHED_VERSION}.pom")
      pomFile.setText("""<?xml version="1.0" encoding="UTF-8"?>
<project xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd" xmlns="http://maven.apache.org/POM/4.0.0"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <modelVersion>4.0.0</modelVersion>
  <groupId>app.notifee</groupId>
  <artifactId>core</artifactId>
  <version>${PATCHED_VERSION}</version>
  <packaging>aar</packaging>
</project>
""", "UTF-8")
      println "[${MARKER}] Built patched app.notifee:core:${PATCHED_VERSION}"
    } catch (Throwable t) {
      println "[${MARKER}] WARNING: falling back to stock Notifee AAR: " + t.message
      notifeePatchedAarFile.delete()
    }
  }
}
// END ${MARKER}`;
}

const REPO_LINES = [
  `    maven { url "$rootDir/.notifee-patched-m2" } // ${MARKER}-patched`,
  `    maven { url "$rootDir/../node_modules/@notifee/react-native/android/libs" } // ${MARKER}`,
].join('\n');

const FORCE_RESOLUTION_BLOCK = `  if (new File(rootDir, ".notifee-patched-m2/app/notifee/core/${PATCHED_VERSION}/core-${PATCHED_VERSION}.aar").exists()) {
    configurations.all {
      resolutionStrategy {
        force "app.notifee:core:${PATCHED_VERSION}"
      }
    }
  }`;

function applyNotifeeMavenPatch(contents) {
  if (typeof contents !== 'string' || contents.includes(MARKER)) return contents;
  const patchBlock = buildGroovyPatchBlock();
  return contents.replace(
    /(allprojects\s*\{\s*\n\s*repositories\s*\{\s*\n)/,
    `${patchBlock}\n\n$1${REPO_LINES}\n`,
  ).replace(
    /(allprojects\s*\{\s*\n)/,
    `$1${FORCE_RESOLUTION_BLOCK}\n`,
  );
}

function withNotifeeMavenRepo(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') return cfg;
    cfg.modResults.contents = applyNotifeeMavenPatch(cfg.modResults.contents);
    return cfg;
  });
}

withNotifeeMavenRepo.PATCHED_VERSION = PATCHED_VERSION;
withNotifeeMavenRepo.PATCH_SOURCES = PATCH_SOURCES;
withNotifeeMavenRepo.applyNotifeeMavenPatch = applyNotifeeMavenPatch;

module.exports = withNotifeeMavenRepo;
