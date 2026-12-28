import java.util.Base64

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

    buildTypes {
        release {
            // مفتاح التوقيع عند من ينشر، ولا يدخل المستودع: mobile/release/sign.sh يوقّع به بعد البناء
            signingConfig = signingConfigs.getByName("debug")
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
