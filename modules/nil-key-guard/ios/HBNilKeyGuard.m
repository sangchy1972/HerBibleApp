// HBNilKeyGuard — a nil dictionary key from ANY SDK becomes a Crashlytics
// non-fatal instead of a crash (2026-09-30).
//
// 2026-09-28, 5:56–7:47 PM PDT: every iOS user (20 crashes / 20 users, 1.6.2
// and 1.7.1 alike) died with
//   NSInvalidArgumentException
//   *** -[__NSDictionaryM setObject:forKeyedSubscript:]: key cannot be nil
// thrown from a heap block on a serial dispatch queue whose whole body was
// that one subscript store. The block's own frame is elided by the tail call
// into objc_msgSend, so the report names no library at all — only
// CoreFoundation, libobjc and libdispatch. Nothing this app writes runs on
// such a queue; the store belongs to one of the binary SDKs the process
// hosts (Google Mobile Ads + Liftoff, the Facebook SDK, Firebase Analytics)
// and was fed by a server response during that window: the AdMob account
// had no change, Android saw nothing, and the burst ended by itself. A crash
// whose owner cannot be seen cannot be fixed at its source. It can be made
// non-fatal, and it can be made to name its owner next time.
//
// +load runs at image load, before main() and before any SDK dispatches a
// block. The concrete mutable classes (__NSDictionaryM behind
// NSMutableDictionary, __NSCFDictionary behind a CF-created one) are
// resolved at runtime from real instances, never spelled — no private symbol
// lands in the binary. Each guarded setter keeps the original behaviour
// whenever the arguments are legal; an illegal call (nil key, or a nil object
// for setObject:forKey:) skips the store, records a Crashlytics non-fatal
// carrying the DISPATCH QUEUE LABEL, the thread and the stack — the label is
// what finally names the SDK — and returns as if nothing happened. The first
// five per process reach Crashlytics; every one is NSLogged. Crashlytics is
// reached by reflection so this module depends on nothing and compiles alone.
//
// Receipt: modules/nil-key-guard/ios/__tests__/harness.m compiles this file
// against macOS Foundation (the same concrete classes exist there) and proves
// the four illegal calls survive while the legal ones behave.

#import <Foundation/Foundation.h>
#import <objc/message.h>
#import <objc/runtime.h>
#import <stdatomic.h>

typedef void (*HBSetIMP)(id, SEL, id, id);
typedef void (*HBRemoveIMP)(id, SEL, id);

typedef struct { Class cls; SEL sel; IMP orig; } HBSlot;
static HBSlot hb_slots[12];
static int hb_slotCount = 0;

// The original implementation for this receiver: the nearest guarded class
// on its superclass chain that recorded one for the selector.
static IMP HBOriginal(id self, SEL sel) {
  for (Class c = object_getClass(self); c != Nil; c = class_getSuperclass(c)) {
    for (int i = 0; i < hb_slotCount; i++) {
      if (hb_slots[i].cls == c && hb_slots[i].sel == sel) return hb_slots[i].orig;
    }
  }
  return NULL;
}

static void HBReport(id self, SEL sel, id key, id object) {
  static atomic_int total = 0;
  int n = atomic_fetch_add(&total, 1) + 1;
  const char *label = dispatch_queue_get_label(DISPATCH_CURRENT_QUEUE_LABEL);
  NSString *queue = (label != NULL && label[0] != '\0') ? [NSString stringWithUTF8String:label] : @"(unlabeled queue)";
  NSString *thread = [NSThread isMainThread] ? @"main" : ([NSThread currentThread].name ?: @"");
  NSString *what = [NSString stringWithFormat:@"-[%@ %@] refused: key %@, object %@, queue \"%@\", thread \"%@\"",
                    NSStringFromClass(object_getClass(self)), NSStringFromSelector(sel),
                    key ? @"present" : @"nil",
                    object ? NSStringFromClass(object_getClass(object)) : @"nil",
                    queue, thread];
  NSLog(@"[HBNilKeyGuard] %@", what);
  if (n > 5) return;

  Class crashlytics = NSClassFromString(@"FIRCrashlytics");
  if (crashlytics == Nil) return;
  id instance = ((id (*)(id, SEL))objc_msgSend)(crashlytics, sel_registerName("crashlytics"));
  if (instance == nil) return;
  NSArray<NSString *> *symbols = [NSThread callStackSymbols];
  NSString *stack = [[symbols subarrayWithRange:NSMakeRange(0, MIN(symbols.count, (NSUInteger)24))] componentsJoinedByString:@"\n"];
  NSError *error = [NSError errorWithDomain:@"HBNilKeyGuard"
                                       code:(key == nil ? 1 : 2)
                                   userInfo:@{ NSLocalizedDescriptionKey: what,
                                               @"queue": queue,
                                               @"thread": thread,
                                               @"count": @(n),
                                               @"stack": stack }];
  ((void (*)(id, SEL, id, id))objc_msgSend)(instance, sel_registerName("setCustomValue:forKey:"), queue, @"nil_key_queue");
  ((void (*)(id, SEL, id))objc_msgSend)(instance, sel_registerName("log:"), [@"[HBNilKeyGuard] " stringByAppendingString:what]);
  ((void (*)(id, SEL, id))objc_msgSend)(instance, sel_registerName("recordError:"), error);
}

// dict[key] = object — a nil OBJECT is legal here (it removes the key); only
// a nil key is refused.
static void hb_setObjectForKeyedSubscript(id self, SEL _cmd, id object, id key) {
  if (key == nil) { HBReport(self, _cmd, key, object); return; }
  HBSetIMP orig = (HBSetIMP)HBOriginal(self, _cmd);
  if (orig) orig(self, _cmd, object, key);
}

// [dict setObject:object forKey:key] — both must be present.
static void hb_setObjectForKey(id self, SEL _cmd, id object, id key) {
  if (key == nil || object == nil) { HBReport(self, _cmd, key, object); return; }
  HBSetIMP orig = (HBSetIMP)HBOriginal(self, _cmd);
  if (orig) orig(self, _cmd, object, key);
}

// [dict removeObjectForKey:nil] throws the same "key cannot be nil".
static void hb_removeObjectForKey(id self, SEL _cmd, id key) {
  if (key == nil) { HBReport(self, _cmd, key, nil); return; }
  HBRemoveIMP orig = (HBRemoveIMP)HBOriginal(self, _cmd);
  if (orig) orig(self, _cmd, key);
}

static void HBInstall(Class cls, SEL sel, IMP replacement) {
  if (cls == Nil || hb_slotCount >= (int)(sizeof(hb_slots) / sizeof(hb_slots[0]))) return;
  Method method = class_getInstanceMethod(cls, sel);
  if (method == NULL) return;
  IMP orig = method_getImplementation(method);
  if (orig == replacement) return;   // inherited from a class guarded earlier
  hb_slots[hb_slotCount++] = (HBSlot){ cls, sel, orig };
  // class_replaceMethod overrides on THIS class whether it implemented the
  // selector itself or inherited it, so a superclass keeps its own entry.
  class_replaceMethod(cls, sel, replacement, method_getTypeEncoding(method));
}

@interface HBNilKeyGuard : NSObject
@end

@implementation HBNilKeyGuard

+ (void)load {
  @autoreleasepool {
    Class mutable = object_getClass([[NSMutableDictionary alloc] init]);
    CFMutableDictionaryRef cf = CFDictionaryCreateMutable(kCFAllocatorDefault, 0, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    Class bridged = object_getClass((__bridge id)cf);
    CFRelease(cf);
    // Concrete classes first (their own overrides are captured with their true
    // originals), the abstract class last (custom subclasses inherit the guard).
    Class targets[] = { mutable, bridged, [NSMutableDictionary class] };
    for (size_t i = 0; i < sizeof(targets) / sizeof(targets[0]); i++) {
      HBInstall(targets[i], @selector(setObject:forKeyedSubscript:), (IMP)hb_setObjectForKeyedSubscript);
      HBInstall(targets[i], @selector(setObject:forKey:), (IMP)hb_setObjectForKey);
      HBInstall(targets[i], @selector(removeObjectForKey:), (IMP)hb_removeObjectForKey);
    }
  }
}

@end
