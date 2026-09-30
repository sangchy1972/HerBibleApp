// macOS receipt for HBNilKeyGuard: the same concrete classes exist in macOS
// Foundation. Build WITH the guard → exit 0; build WITHOUT it → the first
// illegal call throws NSInvalidArgumentException and the process aborts.
//   clang -fobjc-arc -framework Foundation ../HBNilKeyGuard.m harness.m -o guard_on && ./guard_on
#import <Foundation/Foundation.h>

int main(void) {
  @autoreleasepool {
    id nilKey = nil;
    NSMutableDictionary *d = [NSMutableDictionary dictionary];
    d[nilKey] = @1;                    // subscript, nil key
    [d setObject:@2 forKey:nilKey];    // setObject:forKey:, nil key
    [d setObject:nilKey forKey:@"k"];  // setObject:forKey:, nil object
    [d removeObjectForKey:nilKey];     // removeObjectForKey:, nil key
    d[@"ok"] = @3;
    [d setObject:@4 forKey:@"ok2"];
    d[@"ok"] = nil;                    // legal: removes "ok"
    [d removeObjectForKey:@"gone"];    // legal: absent key
    CFMutableDictionaryRef cf = CFDictionaryCreateMutable(NULL, 0, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    NSMutableDictionary *cd = (__bridge_transfer NSMutableDictionary *)cf;
    cd[nilKey] = @1;
    cd[@"x"] = @1;
    dispatch_queue_t q = dispatch_queue_create("com.example.sdk.serial", DISPATCH_QUEUE_SERIAL);
    dispatch_sync(q, ^{ d[nilKey] = @9; });   // the crash's own shape
    BOOL ok = d.count == 1 && [d[@"ok2"] isEqual:@4] && cd.count == 1 && [cd[@"x"] isEqual:@1];
    NSLog(@"harness: %@ d=%@ cd=%@", ok ? @"OK" : @"FAIL", d, cd);
    return ok ? 0 : 1;
  }
}
