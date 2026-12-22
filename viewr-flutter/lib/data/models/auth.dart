import 'package:json_annotation/json_annotation.dart';

part 'auth.g.dart';

// ── Auth ─────────────────────────────────────────────────────────────────────

@JsonSerializable(createFactory: false)
class LoginRequest {
  final String email;
  final String password;
  const LoginRequest({required this.email, required this.password});
  Map<String, dynamic> toJson() => _$LoginRequestToJson(this);
}

@JsonSerializable(createToJson: false)
class LoginResponse {
  final bool ok;
  final String? id;
  final String? token;
  final String? error;
  const LoginResponse({this.ok = false, this.id, this.token, this.error});
  factory LoginResponse.fromJson(Map<String, dynamic> json) =>
      _$LoginResponseFromJson(json);
}

// ── Profiles & account management ─────────────────────────────────────────────

/// A family profile. Covers the union of every shape the web returns (list adds
/// `email`/`locked`; session/switch return only id/name/avatar/color/accent).
@JsonSerializable(createToJson: false)
class Profile {
  final String id;
  final String name;
  final String color;
  final String accent;
  final String? avatar;
  final String? email;
  final bool locked;

  const Profile({
    this.id = '',
    this.name = '',
    this.color = '#3ea6ff',
    this.accent = '#3ea6ff',
    this.avatar,
    this.email,
    this.locked = false,
  });

  factory Profile.fromJson(Map<String, dynamic> json) =>
      _$ProfileFromJson(json);
}

@JsonSerializable(includeIfNull: false, createFactory: false)
class CreateProfileBody {
  final String name;
  final String email;
  final String password;
  final String? color;
  const CreateProfileBody({
    required this.name,
    required this.email,
    required this.password,
    this.color,
  });
  Map<String, dynamic> toJson() => _$CreateProfileBodyToJson(this);
}

/// PATCH /api/profiles/:id — every field optional; nulls are dropped so only the
/// values actually set are sent (the web route keys off which keys are present).
@JsonSerializable(includeIfNull: false, createFactory: false)
class UpdateProfileBody {
  final String? name;
  final String? email;
  final String? avatar;
  final String? color;
  final String? accent;
  final String? password;
  final bool? clearPassword;
  const UpdateProfileBody({
    this.name,
    this.email,
    this.avatar,
    this.color,
    this.accent,
    this.password,
    this.clearPassword,
  });
  Map<String, dynamic> toJson() => _$UpdateProfileBodyToJson(this);
}

@JsonSerializable(includeIfNull: false, createFactory: false)
class SwitchBody {
  final String profileId;
  final String? password;
  const SwitchBody({required this.profileId, this.password});
  Map<String, dynamic> toJson() => _$SwitchBodyToJson(this);
}

@JsonSerializable(includeIfNull: false, createFactory: false)
class VerifyBody {
  final String id;
  final String? password;
  const VerifyBody({required this.id, this.password});
  Map<String, dynamic> toJson() => _$VerifyBodyToJson(this);
}

@JsonSerializable(createToJson: false)
class OkResponse {
  final bool ok;
  const OkResponse({this.ok = false});
  factory OkResponse.fromJson(Map<String, dynamic> json) =>
      _$OkResponseFromJson(json);
}
