import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'platform/desktop_webview.dart';
import 'platform/local_server.dart';
import 'platform/odonto_embed.dart';

/// URL del servidor local Express (API + frontend build).
String get serverUrl {
  const fromEnv = String.fromEnvironment('ODONTO_URL', defaultValue: '');
  if (fromEnv.isNotEmpty) return fromEnv;
  // Emulador Android: localhost del host es 10.0.2.2
  if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
    return 'http://10.0.2.2:3001';
  }
  return 'http://localhost:3001';
}

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const OdontoArtApp());
}

class OdontoArtApp extends StatelessWidget {
  const OdontoArtApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'OdontoArt',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0D7A7A),
          brightness: Brightness.light,
        ),
        useMaterial3: true,
      ),
      home: const OdontoHomePage(),
    );
  }
}

class OdontoHomePage extends StatefulWidget {
  const OdontoHomePage({super.key});

  @override
  State<OdontoHomePage> createState() => _OdontoHomePageState();
}

class _OdontoHomePageState extends State<OdontoHomePage> {
  WebViewController? _nativeWebView;
  bool _checking = true;
  bool _ready = false;
  bool _savingMysql = false;
  String? _error;
  late final String _viewType =
      'odontoart-iframe-${DateTime.now().millisecondsSinceEpoch}';
  final _mysqlHost = TextEditingController(text: 'localhost');
  final _mysqlUser = TextEditingController(text: 'root');
  final _mysqlPassword = TextEditingController();

  bool get _isWindowsDesktop =>
      !kIsWeb && defaultTargetPlatform == TargetPlatform.windows;

  @override
  void initState() {
    super.initState();
    _loadMysqlForm();
    _retry();
  }

  Future<void> _loadMysqlForm() async {
    if (!_isWindowsDesktop) return;
    final settings = await loadMysqlSettings();
    if (!mounted) return;
    _mysqlHost.text = settings.host;
    _mysqlUser.text = settings.user;
    _mysqlPassword.text = settings.password;
  }

  @override
  void dispose() {
    stopLocalServer();
    _mysqlHost.dispose();
    _mysqlUser.dispose();
    _mysqlPassword.dispose();
    super.dispose();
  }

  Future<void> _bootWeb() async {
    setState(() {
      _checking = true;
      _error = null;
      _ready = false;
    });

    try {
      final online = await _waitForServer();
      if (!mounted) return;

      if (!online) {
        setState(() {
          _error =
              'No hay respuesta de $serverUrl.\nArranque el servidor Node (npm start) y pulse Reintentar.';
          _checking = false;
          _ready = false;
        });
        return;
      }

      registerOdontoIframe(_viewType, serverUrl);
      if (!mounted) return;
      setState(() {
        _ready = true;
        _checking = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _ready = false;
        _checking = false;
        _error = 'No se pudo incrustar la app web:\n$e';
      });
    }
  }

  Future<void> _bootNative() async {
    setState(() {
      _checking = true;
      _error = null;
      _ready = false;
      _nativeWebView = null;
    });

    try {
      final online = await _isServerUp();
      if (!mounted) return;

      if (!online) {
        setState(() {
          _error =
              'No hay respuesta de $serverUrl.\nArranque el servidor y pulse Reintentar.';
          _checking = false;
        });
        return;
      }

      final controller = WebViewController()
        ..setJavaScriptMode(JavaScriptMode.unrestricted)
        ..setBackgroundColor(const Color(0xFFF3F7F8))
        ..setNavigationDelegate(
          NavigationDelegate(
            onWebResourceError: (error) {
              if (!mounted) return;
              setState(() {
                _ready = false;
                _checking = false;
                _error =
                    'Error al cargar la app: ${error.description}\nURL: $serverUrl';
              });
            },
            onPageFinished: (_) {
              if (!mounted) return;
              setState(() {
                _ready = true;
                _checking = false;
              });
            },
          ),
        )
        ..loadRequest(Uri.parse(serverUrl));

      // Mostrar WebView aunque la página aún cargue (evita spinner eterno).
      setState(() {
        _nativeWebView = controller;
        _ready = true;
        _checking = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'No se pudo iniciar OdontoArt:\n$e';
        _ready = false;
        _checking = false;
      });
    }
  }

  Future<bool> _isServerUp() async {
    try {
      final res = await http
          .get(Uri.parse('$serverUrl/api/health'))
          .timeout(const Duration(seconds: 2));
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  Future<bool> _waitForServer({int attempts = 8}) async {
    for (var i = 0; i < attempts; i++) {
      if (await _isServerUp()) return true;
      await Future<void>.delayed(const Duration(milliseconds: 400));
    }
    return false;
  }

  Future<void> _openInBrowser() async {
    final uri = Uri.parse(serverUrl);
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  Future<void> _retry() async {
    if (kIsWeb) {
      await _bootWeb();
    } else if (defaultTargetPlatform == TargetPlatform.windows) {
      await _bootWindows();
    } else {
      await _bootNative();
    }
  }

  Future<void> _bootWindows() async {
    setState(() {
      _checking = true;
      _error = null;
      _ready = false;
      _nativeWebView = null;
    });

    try {
      var online = await _isServerUp();
      if (!online) {
        final startError = await ensureLocalServer();
        online = await _waitForServer(attempts: 12);
        if (!mounted) return;
        if (!online) {
          setState(() {
            _error = startError ??
                'No hay respuesta de $serverUrl.\n'
                    'Instale MySQL 8 con el instalador gráfico y deje el servicio iniciado con Windows.';
            _checking = false;
          });
          return;
        }
      }

      if (!mounted) return;
      setState(() {
        _ready = true;
        _checking = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'No se pudo iniciar OdontoArt:\n$e';
        _ready = false;
        _checking = false;
      });
    }
  }

  Future<void> _saveMysqlAndRetry() async {
    setState(() => _savingMysql = true);
    try {
      await saveMysqlSettings(
        MysqlSettings(
          host: _mysqlHost.text.trim().isEmpty ? 'localhost' : _mysqlHost.text.trim(),
          user: _mysqlUser.text.trim().isEmpty ? 'root' : _mysqlUser.text.trim(),
          password: _mysqlPassword.text,
        ),
      );
      await stopLocalServer();
      await _retry();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'No se pudo guardar la configuración:\n$e';
      });
    } finally {
      if (mounted) setState(() => _savingMysql = false);
    }
  }

  Future<void> _openMysqlInstaller() async {
    await launchUrl(
      Uri.parse('https://dev.mysql.com/downloads/installer/'),
      mode: LaunchMode.externalApplication,
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_checking) {
      return const Scaffold(
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'OdontoArt',
                style: TextStyle(
                  fontSize: 32,
                  fontWeight: FontWeight.bold,
                  color: Color(0xFF0F2A32),
                ),
              ),
              SizedBox(height: 8),
              Text('Conectando al servidor local…'),
              SizedBox(height: 24),
              CircularProgressIndicator(color: Color(0xFF0D7A7A)),
            ],
          ),
        ),
      );
    }

    if (_ready) {
      if (kIsWeb) {
        return Scaffold(
          body: SizedBox.expand(
            child: HtmlElementView(viewType: _viewType),
          ),
        );
      }
      if (defaultTargetPlatform == TargetPlatform.windows) {
        return Scaffold(
          body: WindowsAppWebView(url: serverUrl),
        );
      }
      if (_nativeWebView != null) {
        return Scaffold(
          body: SafeArea(
            child: WebViewWidget(controller: _nativeWebView!),
          ),
        );
      }
    }

    return Scaffold(
      backgroundColor: const Color(0xFFF3F7F8),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 440),
          child: Card(
            margin: const EdgeInsets.all(24),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text(
                    'OdontoArt',
                    style: TextStyle(
                      fontSize: 28,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF0F2A32),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    _error ?? 'Servidor no disponible',
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Color(0xFF8A3A28)),
                  ),
                  const SizedBox(height: 12),
                  if (_isWindowsDesktop) ...[
                    const Text(
                      'En este equipo solo hace falta MySQL 8 instalado '
                      '(instalador gráfico, servicio iniciado con Windows). '
                      'Si root tiene contraseña, escríbala y pulse Guardar.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13, color: Color(0xFF4A6670)),
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _mysqlHost,
                      decoration: const InputDecoration(
                        labelText: 'Servidor MySQL',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _mysqlUser,
                      decoration: const InputDecoration(
                        labelText: 'Usuario',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _mysqlPassword,
                      obscureText: true,
                      decoration: const InputDecoration(
                        labelText: 'Contraseña de MySQL',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                    const SizedBox(height: 16),
                    FilledButton.icon(
                      onPressed: _savingMysql ? null : _saveMysqlAndRetry,
                      icon: const Icon(Icons.save),
                      label: Text(_savingMysql ? 'Guardando…' : 'Guardar y reintentar'),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF0D7A7A),
                      ),
                    ),
                    TextButton(
                      onPressed: _savingMysql ? null : _retry,
                      child: const Text('Reintentar'),
                    ),
                    TextButton(
                      onPressed: _openMysqlInstaller,
                      child: const Text('Descargar instalador de MySQL'),
                    ),
                    TextButton(
                      onPressed: () {
                        launchUrl(
                          Uri.parse(
                            'https://developer.microsoft.com/microsoft-edge/webview2/',
                          ),
                          mode: LaunchMode.externalApplication,
                        );
                      },
                      child: const Text('Descargar WebView2 (si falta)'),
                    ),
                  ] else ...[
                    const Text(
                      'Ejecute en una terminal:\n'
                      'npm run build --prefix client\n'
                      'npm start --prefix server',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 13, color: Color(0xFF4A6670)),
                    ),
                    const SizedBox(height: 20),
                    FilledButton.icon(
                      onPressed: _retry,
                      icon: const Icon(Icons.refresh),
                      label: const Text('Reintentar'),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF0D7A7A),
                      ),
                    ),
                  ],
                  TextButton(
                    onPressed: _openInBrowser,
                    child: Text('Abrir $serverUrl'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
