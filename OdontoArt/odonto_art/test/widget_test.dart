import 'package:flutter_test/flutter_test.dart';
import 'package:odonto_art/main.dart';

void main() {
  testWidgets('OdontoArt inicia sin demo de Flutter', (WidgetTester tester) async {
    await tester.pumpWidget(const OdontoArtApp());
    expect(find.text('OdontoArt'), findsWidgets);
    expect(find.text('Flutter Demo Home Page'), findsNothing);
  });
}
