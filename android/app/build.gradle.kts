import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The web app in ../../rocky is the single source of truth; it is copied
// into the APK's assets at build time.
val copyRockyWeb by tasks.registering(Sync::class) {
    from(rootProject.file("../rocky"))
    into(layout.buildDirectory.dir("generated/rockyAssets/rocky"))
}

// Optional release signing: create android/keystore.properties with
// storeFile, storePassword, keyAlias, keyPassword. Otherwise the release
// APK is signed with the debug key so it still installs.
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.rocky.deskbot"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.rocky.deskbot"
        minSdk = 24
        targetSdk = 35
        versionCode = 4
        versionName = "1.3"
    }

    signingConfigs {
        if (keystoreProps.isNotEmpty()) {
            create("release") {
                storeFile = rootProject.file(keystoreProps["storeFile"] as String)
                storePassword = keystoreProps["storePassword"] as String
                keyAlias = keystoreProps["keyAlias"] as String
                keyPassword = keystoreProps["keyPassword"] as String
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/rockyAssets"))

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

tasks.named("preBuild") { dependsOn(copyRockyWeb) }

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}
