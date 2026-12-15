import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web3dart/web3dart.dart';
import 'package:campus/identity.dart';
import 'package:campus/chain.dart';

void main(){
 test('Isolated EVM: sign, publish, vote once, audit and recover',()async{
  final chain=Chain(testNode:'http://127.0.0.1:18598');
  final config=jsonDecode(Platform.environment['CV_TEST_DEPLOYMENT']!);
  await chain.init(artifactData:jsonDecode(File('assets/contract.json').readAsStringSync()),deployment:config);
  SharedPreferences.setMockInitialValues({});
  final prefs=await SharedPreferences.getInstance();
  final a=Account((key:EthPrivateKey.fromHex(config['testSigner']),store:<String,dynamic>{}),'local');
  expect(toAddr(await chain.one('admin',[])),a.address);
  Future<Data> send(String f,List args,String event)=>chain.send(a,f,args,event,(_)async=>true,()=>true,prefs);
  final n=now(),id=BigInt.one;
  await send('createElection',['原生应用测试','仅本地',['甲','乙'],BigInt.from(n+300),BigInt.from(n+800)],'ElectionCreated');
  await send('setEligibility',[id,[addr(a.address)],true],'EligibilityChanged');
  expect(await chain.members(1),[a.address]);
  await send('publishElection',[id],'ElectionPublished');
  await chain.rpc('evm_increaseTime',[350]);await chain.rpc('evm_mine',[]);
  expect((await chain.poll(1,await chain.height())).phase,2);
  await send('vote',[id,BigInt.one],'VoteCast');
  final r=await chain.rights(1,a.address);
  expect(r['voted'],true);expect(r['choice'],1);
  final audit=await chain.audit(1,(_){});
  expect(audit['ok'],true);expect(audit['counts'],[0,1]);
  expect((await chain.events('VoteCast',await chain.height(),voter:a.address)).length,1);
  await expectLater(send('vote',[id,BigInt.one],'VoteCast'),throwsA(isA<Notice>()));
  chain.client.close();
 },skip:!Platform.environment.containsKey('CV_TEST_DEPLOYMENT'),timeout:const Timeout(Duration(minutes:2)));
}
