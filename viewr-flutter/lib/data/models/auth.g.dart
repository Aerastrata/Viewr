// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'auth.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

Map<String, dynamic> _$LoginRequestToJson(LoginRequest instance) =>
    <String, dynamic>{'email': instance.email, 'password': instance.password};

LoginResponse _$LoginResponseFromJson(Map<String, dynamic> json) =>
    LoginResponse(
      ok: json['ok'] as bool? ?? false,
      id: json['id'] as String?,
      token: json['token'] as String?,
      error: json['error'] as String?,
    );

Profile _$ProfileFromJson(Map<String, dynamic> json) => Profile(
  id: json['id'] as String? ?? '',
  name: json['name'] as String? ?? '',
  color: json['color'] as String? ?? '#3ea6ff',
  accent: json['accent'] as String? ?? '#3ea6ff',
  avatar: json['avatar'] as String?,
  email: json['email'] as String?,
  locked: json['locked'] as bool? ?? false,
);

Map<String, dynamic> _$CreateProfileBodyToJson(CreateProfileBody instance) =>
    <String, dynamic>{
      'name': instance.name,
      'email': instance.email,
      'password': instance.password,
      'color': ?instance.color,
    };

Map<String, dynamic> _$UpdateProfileBodyToJson(UpdateProfileBody instance) =>
    <String, dynamic>{
      'name': ?instance.name,
      'email': ?instance.email,
      'avatar': ?instance.avatar,
      'color': ?instance.color,
      'accent': ?instance.accent,
      'password': ?instance.password,
      'clearPassword': ?instance.clearPassword,
    };

Map<String, dynamic> _$SwitchBodyToJson(SwitchBody instance) =>
    <String, dynamic>{
      'profileId': instance.profileId,
      'password': ?instance.password,
    };

Map<String, dynamic> _$VerifyBodyToJson(VerifyBody instance) =>
    <String, dynamic>{'id': instance.id, 'password': ?instance.password};

OkResponse _$OkResponseFromJson(Map<String, dynamic> json) =>
    OkResponse(ok: json['ok'] as bool? ?? false);
