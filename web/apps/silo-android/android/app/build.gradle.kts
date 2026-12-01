plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Build profile (web/profiles.mjs): prod (default, mainnet configuration) or test (devnet + stagenet, local test server).
// The test profile installs beside the real app under its own id and label, and can never carry the prod configuration:
// MainActivity refuses a bundle whose SHELL_POLICY.json profile differs from this one.
val siloProfile = (findProperty("siloProfile") as String?) ?: "prod"
require(siloProfile == "prod" || siloProfile == "test") { "siloProfile must be prod or test" }
val testProfile = siloProfile == "test"
// Test profile only: a second, separate install (own app id and storage) for clean-restore checks, e.g. -PsiloTestInstance=restore.
val testInstance = (findProperty("siloTestInstance") as String?)?.also {
    require(testProfile && Regex("^[a-z]{1,12}$").matches(it)) { "siloTestInstance needs the test profile and a short lowercase name" }
}

android {
    namespace = "fun.grainpad.silo"
    compileSdk = 36
    defaultConfig {
        applicationId = "trading.silo.wallet"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
        buildConfigField("String", "SILO_PROFILE", "\"$siloProfile\"")
        if (testProfile) applicationIdSuffix = if (testInstance != null) ".test.$testInstance" else ".test"
        manifestPlaceholders["appLabel"] = if (testInstance != null) "Silo TEST $testInstance" else if (testProfile) "Silo TEST" else "Silo"
        manifestPlaceholders["networkSecurityConfig"] = if (testProfile) "@xml/network_security_config_test" else "@xml/network_security_config"
        manifestPlaceholders["usesCleartext"] = if (testProfile) "true" else "false"
    }
    buildTypes {
        // Release is built UNSIGNED on purpose: the unsigned APK is what two machines compare byte for byte.
        // Signing happens outside Gradle (build.sh signs a copy with a throwaway test key; the real key is the owner's).
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            isDebuggable = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
        debug { applicationIdSuffix = ".debug" }
    }
    buildFeatures { buildConfig = true }
    // No Google-encrypted dependency blob in the APK: it cannot be inspected and F-Droid rejects it.
    dependenciesInfo { includeInApk = false; includeInBundle = false }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    // The web bundle is built by ../web/build.mjs into src/main/assets/www.
    sourceSets["main"].assets.srcDirs("src/main/assets")
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.core:core-ktx:1.15.0")
    // JVM unit tests of the save-recovery rules (SiloSaveRecovery.kt); never packaged into the APK.
    testImplementation("junit:junit:4.13.2")
    
    
}
