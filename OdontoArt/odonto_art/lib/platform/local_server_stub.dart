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

Future<String?> ensureLocalServer() async => null;

Future<void> stopLocalServer() async {}

Future<MysqlSettings> loadMysqlSettings() async => MysqlSettings();

Future<void> saveMysqlSettings(MysqlSettings settings) async {}
