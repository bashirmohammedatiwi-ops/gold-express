import java.util.Base64
import java.util.Properties

plugins {
    id("com.android.application")
    // بعد إضافة أندرويد، كما يطلب Flutter
    id("dev.flutter.flutter-gradle-plugin")
}

/** كما كُتب عند البناء: --dart-define=TRAINING=true */
val isTraining =
    (findProperty("dart-defines") as String?)
        .orEmpty()
        .split(",")
        .any { String(Base64.getDecoder().decode(it)) == "TRAINING=true" }

/** مفتاح التوقيع عند من ينشر، ولا يدخل المستودع. بلا ملفه يُوقَّع بمفتاح التطوير */
val signingKey =
    rootProject.file("key.properties").takeIf { it.exists() }?.let { file ->
        Properties().apply { file.inputStream().use(::load) }
    }

android {
    namespace = "com.dahabexpress.merchant"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.dahabexpress.merchant"
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        manifestPlaceholders["appLabel"] = "ذهب اكسبرس للتجار"
        // نسخة التدريب تطبيق آخر على الهاتف، فلا تحل محل الحقيقية ولا تختلط بها
        if (isTraining) {
            applicationIdSuffix = ".training"
            manifestPlaceholders["appLabel"] = "تدريب التاجر"
        }
    }

    signingConfigs {
        signingKey?.let { key ->
            create("release") {
                storeFile = file(key.getProperty("storeFile"))
                storePassword = key.getProperty("storePassword")
                keyAlias = key.getProperty("keyAlias")
                keyPassword = key.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName(if (signingKey == null) "debug" else "release")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
