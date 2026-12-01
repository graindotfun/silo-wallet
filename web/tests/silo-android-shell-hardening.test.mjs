import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
// Source guards for the Android shell's release protections (the shell has no instrumented tests; these keep the lines from
// silently disappearing in a refactor).
const src=readFileSync(new URL('../apps/silo-android/android/app/src/main/kotlin/fun/grainpad/silo/MainActivity.kt',import.meta.url),'utf8');
test('screen capture is blocked unless a debug build was started with the lift flag',()=>{
 assert.match(src,/BuildConfig\.DEBUG && intent\.getBooleanExtra\("silo_test_screenshots", false\)/);
 assert.match(src,/if \(!testScreenshots\) window\.setFlags\(WindowManager\.LayoutParams\.FLAG_SECURE/);
});
test('WebView debugging only in debug builds',()=>{assert.match(src,/WebView\.setWebContentsDebuggingEnabled\(BuildConfig\.DEBUG\)/);});
test('wallet WebView is accessibility-data-sensitive on Android 14+',()=>{
 assert.match(src,/Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.UPSIDE_DOWN_CAKE\) setAccessibilityDataSensitive\(View\.ACCESSIBILITY_DATA_SENSITIVE_YES\)/);
});
