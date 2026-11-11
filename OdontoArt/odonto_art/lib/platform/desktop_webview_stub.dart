import 'package:flutter/material.dart';

/// Stub for web builds: Windows WebView2 is not used.
class WindowsAppWebView extends StatelessWidget {
  final String url;

  const WindowsAppWebView({super.key, required this.url});

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}
