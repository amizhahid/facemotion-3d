# Browser test portrait fixture

The browser tests fetch `face_model.png` from the official Google AI Edge MediaPipe Web Samples repository at:

https://github.com/google-ai-edge/mediapipe-samples-web/blob/main/public/face_model.png

The source repository is distributed under Apache License 2.0:
https://github.com/google-ai-edge/mediapipe-samples-web/blob/main/LICENSE

The fixture is fetched at test time and is not copied into the application bundle. It is used only for automated browser verification; user photographs are never uploaded by the application.
