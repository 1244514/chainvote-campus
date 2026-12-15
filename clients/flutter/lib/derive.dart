import 'dart:ffi';
import 'dart:convert';
import 'dart:io';
import 'dart:isolate';
import 'package:ffi/ffi.dart';
import 'package:flutter/services.dart';
import 'package:web3dart/web3dart.dart';

Uint8List windowsDerive(String input, Uint8List salt) {
  final lib = DynamicLibrary.open('bcrypt.dll');
  final open = lib
      .lookupFunction<
        Int32 Function(Pointer<IntPtr>, Pointer<Utf16>, Pointer<Void>, Uint32),
        int Function(Pointer<IntPtr>, Pointer<Utf16>, Pointer<Void>, int)
      >('BCryptOpenAlgorithmProvider');
  final close = lib
      .lookupFunction<Int32 Function(IntPtr, Uint32), int Function(int, int)>(
        'BCryptCloseAlgorithmProvider',
      );
  final derive = lib
      .lookupFunction<
        Int32 Function(
          IntPtr,
          Pointer<Uint8>,
          Uint32,
          Pointer<Uint8>,
          Uint32,
          Uint64,
          Pointer<Uint8>,
          Uint32,
          Uint32,
        ),
        int Function(
          int,
          Pointer<Uint8>,
          int,
          Pointer<Uint8>,
          int,
          int,
          Pointer<Uint8>,
          int,
          int,
        )
      >('BCryptDeriveKeyPBKDF2');
  final algo = 'SHA256'.toNativeUtf16(allocator: calloc),
      handle = calloc<IntPtr>();
  final pass = utf8.encode(input);
  final p = calloc<Uint8>(pass.length),
      s = calloc<Uint8>(salt.length),
      out = calloc<Uint8>(32);
  try {
    p.asTypedList(pass.length).setAll(0, pass);
    s.asTypedList(salt.length).setAll(0, salt);
    if (open(handle, algo, nullptr, 8) != 0 ||
        derive(
              handle.value,
              p,
              pass.length,
              s,
              salt.length,
              600000,
              out,
              32,
              0,
            ) !=
            0)
      throw StateError('BCrypt');
    return Uint8List.fromList(out.asTypedList(32));
  } finally {
    if (handle.value != 0) close(handle.value, 0);
    p.asTypedList(pass.length).fillRange(0, pass.length, 0);
    out.asTypedList(32).fillRange(0, 32, 0);
    calloc.free(algo);
    calloc.free(handle);
    calloc.free(p);
    calloc.free(s);
    calloc.free(out);
  }
}

Future<String> deviceProof(String user, String password, String salt) async {
  if (!RegExp(r'^[a-f0-9]{48}$').hasMatch(salt)) throw const FormatException();
  Future<String> derive(String input, Uint8List bytes) async {
    final result = Platform.isWindows
        ? await Isolate.run(() => windowsDerive(input, bytes))
        : await const MethodChannel(
            'chainvote/crypto',
          ).invokeMethod<Uint8List>('derive', {'input': input, 'salt': bytes});
    return bytesToHex(result!, include0x: true);
  }

  return derive(
    await derive(password, utf8.encode('ChainVote account login v1\x00$user')),
    hexToBytes(salt),
  );
}
