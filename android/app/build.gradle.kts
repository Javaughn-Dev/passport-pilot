// The recipe for building the app. After editing this file, click "Sync Now" in Android Studio.

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "com.passportpilot.app"
    // The Android version whose tools we build with. 37 is Android 17.
    compileSdk {
        version = release(37)
    }

    defaultConfig {
        // The app's unique ID. Changing it makes the phone treat this as a different app.
        applicationId = "com.passportpilot.app"
        minSdk = 24 // The oldest Android that can run the app (24 is Android 7)
        targetSdk = 37 // The Android version the app is designed for
        versionCode = 1 // Raise by 1 for each release
        versionName = "1.0" // SAFE TO CHANGE: the version people see

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            optimization {
                enable = true
                packageScope = setOf("androidx.**", "kotlin.**", "kotlinx.**")
            }
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    // Packs the 3D car from the Home Assistant card into the app, so both share one file.
    sourceSets {
        getByName("main") {
            assets.directories.add("../../home-assistant/passport-card")
        }
    }
    buildFeatures {
        compose = true // Compose is the toolkit that draws the screens
    }
}

// Ready-made building blocks. Their version numbers are in gradle/libs.versions.toml.
// "testImplementation" ones are only used for testing and never go into the app.
dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    testImplementation(libs.json)
    testImplementation(libs.junit)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(libs.androidx.junit)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
    debugImplementation(libs.androidx.compose.ui.tooling)
}
