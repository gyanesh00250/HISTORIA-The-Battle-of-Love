# Building HISTORIA 1.0

Start with a clean extraction of HISTORIA_1.0_Source.zip. The Code tab preview alone is incomplete.

## Browser preview

Open HISTORIA as a folder in Acode and preview index.html in landscape. Alternatively, from the extracted root run `python3 -m http.server 8000 --bind 127.0.0.1 --directory HISTORIA` and open http://127.0.0.1:8000 in a browser on that device. Android-specific features depend on the native wrapper.

## Android build

The project uses a shell script on Linux. It has no Gradle wrapper. Use Bash, Python 3, Java 21, Eclipse compiler ECJ 3.39.0, Android SDK Platform 35 and Android SDK Build Tools 35.0.0. Supply your own tools. Adjust these absolute paths for your system.

```bash
export BUILD_TOOLS="$HOME/Android/Sdk/build-tools/35.0.0"
export ANDROID_JAR="$HOME/Android/Sdk/platforms/android-35/android.jar"
export ECJ_JAR="$HOME/tools/ecj.jar"
bash build.sh
```

The output aligned.apk is unsigned. Installation requires signing with your own test key using Android Build Tools apksigner. A differently signed APK cannot update the official playtest in place. Use a separate test device or emulator to avoid losing saves. Never publish a keystore, signing password or password file.

## Layout

- HISTORIA/index.html and HISTORIA/src/main.js contain the browser entry point and game logic.
- HISTORIA/src/sounds.js and voices.js contain the audio implementation and data.
- HISTORIA/asset contains the packaged game images.
- GameActivity.java hosts the game in Android WebView.
- AndroidManifest.xml and res contain Android settings and resources.
