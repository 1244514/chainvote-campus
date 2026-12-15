import 'dart:convert';
import 'dart:io';
import 'package:campus/identity.dart';
void main(List<String> args)async{
 final m=jsonDecode(File(args.first).readAsStringSync());
 final watch=Stopwatch()..start();
 final a=decrypt(m['k'],m['p']);
 if(a.key.address.with0x!=m['address'])throw Exception('Mismatch');
 print('web wallet imported in ${watch.elapsedMilliseconds}ms');
 final proof=proofOf(m['user'],m['p'],m['salt']);
 if(proof!=m['proof'])throw Exception('proof mismatch');
 print('D1 compatible in ${watch.elapsedMilliseconds}ms');
 final b=generate(m['p']);
 File(args.last).writeAsStringSync(jsonEncode({'address':b.key.address.with0x,'key':b.store}));
 print('wallet generated in ${watch.elapsedMilliseconds}ms');
}
