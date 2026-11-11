import 'dart:ui_web' as ui_web;

import 'package:web/web.dart' as web;

void registerOdontoIframe(String viewType, String url) {
  ui_web.platformViewRegistry.registerViewFactory(viewType, (int viewId) {
    final iframe = web.HTMLIFrameElement()
      ..src = url
      ..style.border = 'none'
      ..style.width = '100%'
      ..style.height = '100%'
      ..allow = 'camera; microphone; clipboard-read; clipboard-write'
      ..allowFullscreen = true;
    return iframe;
  });
}
