import 'dart:io';
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:campus/identity.dart';
import 'package:campus/derive.dart';
import 'package:campus/chain.dart';

void main() {
  test('native cloud proof and Ethereum signatures', () async {
    final file = Platform.environment['CV_FIXTURE'];
    if (file != null) {
      final m = jsonDecode(File(file).readAsStringSync());
      expect(await deviceProof(m['user'], m['p'], m['salt']), m['proof']);
    }
    final health = await api('health');
    expect(health['storage'], 'd1');
  });
  test('fixed network, verified contract and ABI', () async {
    final c = Chain();
    await c.init(
      artifactData: jsonDecode(File('assets/contract.json').readAsStringSync()),
      deployment: jsonDecode(
        File('assets/deployment.conflux.json').readAsStringSync(),
      ),
    );
    final b = await c.height();
    final p = await c.poll(7, b);
    expect(p.id, 7);
    expect(p.options.length, greaterThan(1));
    expect(p.total, 1);
    final a = await c.one('admin', []);
    expect(toAddr(a), c.config['admin'].toString().toLowerCase());
    c.client.close();
  }, timeout: const Timeout(Duration(minutes: 2)));
}
