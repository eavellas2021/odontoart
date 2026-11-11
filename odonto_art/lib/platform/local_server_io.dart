import 'dart:io';

import 'package:http/http.dart' as http;

class MysqlSettings {
  String host;
  String port;
  String user;
  String password;
  String database;

  MysqlSettings({
    this.host = 'localhost',
    this.port = '3306',
    this.user = 'root',
    this.password = '',
    this.database = 'odonto_art',
  });
}

Process? _server;
bool _startedByUs = false;
String? _serverLog;

Future<bool> _healthOk() async {
  try {
    final res = await http
        .get(Uri.parse('http://localhost:3001/api/health'))
        .timeout(const Duration(seconds: 2));
    return res.statusCode == 200;
  } catch (_) {
    return false;
  }
}

Directory? findInstallRoot() {
  var dir = File(Platform.resolvedExecutable).parent;
  for (var i = 0; i < 10; i++) {
    final marker = File.fromUri(
      dir.uri.resolve('server/src/index.js'),
    );
    if (marker.existsSync()) return dir;
    final parent = dir.parent;
    if (parent.path == dir.path) break;
    dir = parent;
  }
  return null;
}

File? _findNode(Directory root) {
  final names = <String>[
    'runtime/node/node.exe',
    'runtime/node.exe',
  ];
  for (final name in names) {
    final file = File.fromUri(root.uri.resolve(name));
    if (file.existsSync()) return file;
  }
  try {
    for (final entity in Directory.fromUri(root.uri.resolve('runtime/node/'))
        .listSync(recursive: true)) {
      if (entity is File &&
          entity.uri.pathSegments.last.toLowerCase() == 'node.exe') {
        return entity;
      }
    }
  } catch (_) {}
  return null;
}

Future<void> _tryStartMysqlService() async {
  if (!Platform.isWindows) return;
  const names = [
    'MySQL80',
    'MySQL84',
    'MySQL90',
    'MySQL91',
    'MySQL',
    'MariaDB',
    'mariadb',
    'MySQL57',
  ];
  for (final name in names) {
    final query = await Process.run('sc.exe', ['query', name]);
    final out = '${query.stdout}${query.stderr}';
    if (out.contains('RUNNING')) return;
    if (query.exitCode == 0) {
      await Process.run('net.exe', ['start', name]);
      return;
    }
  }
  await Process.run('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    "Get-Service -ErrorAction SilentlyContinue | Where-Object { \$_.Name -match 'mysql|mariadb' -and \$_.Status -ne 'Running' } | Start-Service -ErrorAction SilentlyContinue",
  ]);
}

String _readEnv(File file) {
  if (!file.existsSync()) return '';
  return file.readAsStringSync();
}

String _upsertEnv(String content, String key, String value) {
  final line = '$key=$value';
  final re = RegExp('^${RegExp.escape(key)}=.*\$', multiLine: true);
  if (re.hasMatch(content)) {
    return content.replaceFirst(re, line);
  }
  final trimmed = content.trimRight();
  if (trimmed.isEmpty) return '$line\n';
  return '$trimmed\n$line\n';
}

String _envValue(String content, String key, String fallback) {
  final match = RegExp(
    '^${RegExp.escape(key)}=(.*)\$',
    multiLine: true,
  ).firstMatch(content);
  if (match == null) return fallback;
  return match.group(1)?.trim() ?? fallback;
}

File? _envFile() {
  final root = findInstallRoot();
  if (root == null) return null;
  return File.fromUri(root.uri.resolve('server/.env'));
}

Future<MysqlSettings> loadMysqlSettings() async {
  final file = _envFile();
  final example = findInstallRoot() == null
      ? null
      : File.fromUri(findInstallRoot()!.uri.resolve('server/.env.example'));
  var content = file != null ? _readEnv(file) : '';
  if (content.isEmpty && example != null && example.existsSync()) {
    content = example.readAsStringSync();
  }
  return MysqlSettings(
    host: _envValue(content, 'MYSQL_HOST', 'localhost'),
    port: _envValue(content, 'MYSQL_PORT', '3306'),
    user: _envValue(content, 'MYSQL_USER', 'root'),
    password: _envValue(content, 'MYSQL_PASSWORD', ''),
    database: _envValue(content, 'MYSQL_DATABASE', 'odonto_art'),
  );
}

Future<void> saveMysqlSettings(MysqlSettings settings) async {
  final root = findInstallRoot();
  if (root == null) {
    throw StateError('No se encontró la carpeta de instalación de OdontoArt.');
  }
  final file = File.fromUri(root.uri.resolve('server/.env'));
  final example = File.fromUri(root.uri.resolve('server/.env.example'));
  var content = _readEnv(file);
  if (content.isEmpty && example.existsSync()) {
    content = example.readAsStringSync();
  }
  content = _upsertEnv(content, 'MYSQL_HOST', settings.host.trim());
  content = _upsertEnv(content, 'MYSQL_PORT', settings.port.trim());
  content = _upsertEnv(content, 'MYSQL_USER', settings.user.trim());
  content = _upsertEnv(content, 'MYSQL_PASSWORD', settings.password);
  content = _upsertEnv(content, 'MYSQL_DATABASE', settings.database.trim());
  content = _upsertEnv(content, 'PORT', '3001');
  file.parent.createSync(recursive: true);
  file.writeAsStringSync(content.endsWith('\n') ? content : '$content\n');
}

Future<void> _stopOwnedServer() async {
  final proc = _server;
  _server = null;
  if (proc == null || !_startedByUs) return;
  try {
    proc.kill(ProcessSignal.sigterm);
  } catch (_) {}
  try {
    await proc.exitCode.timeout(const Duration(seconds: 2));
  } catch (_) {
    try {
      proc.kill(ProcessSignal.sigkill);
    } catch (_) {}
  }
  _startedByUs = false;
}

Future<String?> ensureLocalServer() async {
  if (!Platform.isWindows) return null;
  if (await _healthOk()) return null;

  await _tryStartMysqlService();
  if (await _healthOk()) return null;

  final root = findInstallRoot();
  if (root == null) {
    return 'No se encontró el servidor junto a OdontoArt.exe.\n'
        'Copie la carpeta completa de instalación (no solo el .exe).';
  }

  final envFile = File.fromUri(root.uri.resolve('server/.env'));
  final example = File.fromUri(root.uri.resolve('server/.env.example'));
  if (!envFile.existsSync() && example.existsSync()) {
    envFile.writeAsStringSync(example.readAsStringSync());
  }

  final script = File.fromUri(root.uri.resolve('server/src/index.js'));
  if (!script.existsSync()) {
    return 'Falta server/src/index.js en la carpeta de instalación.';
  }

  final node = _findNode(root);
  final nodePath = node?.path ?? 'node';
  if (node == null) {
    final which = await Process.run('where.exe', ['node']);
    if (which.exitCode != 0) {
      return 'No se encontró Node.js empaquetado en runtime\\node.';
    }
  }

  await _stopOwnedServer();
  _serverLog = '';
  try {
    final proc = await Process.start(
      nodePath,
      [script.path],
      workingDirectory: File.fromUri(root.uri.resolve('server/')).path,
      runInShell: false,
    );
    _server = proc;
    _startedByUs = true;
    proc.stdout.transform(systemEncoding.decoder).listen((data) {
      _serverLog = '${_serverLog ?? ''}$data';
    });
    proc.stderr.transform(systemEncoding.decoder).listen((data) {
      _serverLog = '${_serverLog ?? ''}$data';
    });
  } catch (e) {
    return 'No se pudo arrancar el servidor local:\n$e';
  }

  for (var i = 0; i < 30; i++) {
    if (await _healthOk()) return null;
    final proc = _server;
    if (proc != null) {
      final code = await Future.any<int?>([
        proc.exitCode.then<int?>((v) => v),
        Future<int?>.delayed(const Duration(milliseconds: 400)),
      ]);
      if (code != null) {
        final log = (_serverLog ?? '').trim();
        if (log.contains('ECONNREFUSED') ||
            log.toLowerCase().contains('access denied') ||
            log.contains('ER_ACCESS_DENIED') ||
            log.toLowerCase().contains('mysql')) {
          return 'MySQL no está disponible o la contraseña no coincide.\n'
              'Instale MySQL 8 con el instalador gráfico y deje el servicio '
              'iniciado con Windows. Si root tiene clave, indíquela abajo.';
        }
        return log.isEmpty
            ? 'El servidor se cerró al arrancar (código $code). Revise MySQL.'
            : log;
      }
    } else {
      await Future<void>.delayed(const Duration(milliseconds: 400));
    }
  }

  return 'MySQL no responde en localhost:3306.\n'
      'Instale MySQL 8 (instalador gráfico), marque que inicie con Windows '
      'e indique la contraseña de root si la configuró.';
}

Future<void> stopLocalServer() async {
  await _stopOwnedServer();
}
