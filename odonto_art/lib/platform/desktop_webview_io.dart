import 'package:flutter/material.dart';
import 'package:webview_windows/webview_windows.dart';

/// WebView2 embed for the local OdontoArt server on Windows desktop.
class WindowsAppWebView extends StatefulWidget {
  final String url;

  const WindowsAppWebView({super.key, required this.url});

  @override
  State<WindowsAppWebView> createState() => _WindowsAppWebViewState();
}

class _WindowsAppWebViewState extends State<WindowsAppWebView> {
  final WebviewController _controller = WebviewController();
  String? _error;
  bool _initialized = false;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    try {
      await _controller.initialize();
      await _controller.setBackgroundColor(const Color(0xFFF3F7F8));
      await _controller.setPopupWindowPolicy(WebviewPopupWindowPolicy.allow);
      await _controller.loadUrl(widget.url);
      if (!mounted) return;
      setState(() => _initialized = true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error =
            'No se pudo iniciar WebView2.\nInstale Microsoft Edge WebView2 Runtime e intente de nuevo.\n\n$e';
      });
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            _error!,
            textAlign: TextAlign.center,
            style: const TextStyle(color: Color(0xFF8A3A28)),
          ),
        ),
      );
    }
    if (!_initialized) {
      return const Center(
        child: CircularProgressIndicator(color: Color(0xFF0D7A7A)),
      );
    }
    return Webview(
      _controller,
      permissionRequested: (url, kind, isUserInitiated) async {
        return WebviewPermissionDecision.allow;
      },
    );
  }
}
