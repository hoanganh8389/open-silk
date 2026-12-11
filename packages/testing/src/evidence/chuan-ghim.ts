// @bizcity-layer P testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// TỆP SINH RA bởi tools/el-sync-chuan.mjs từ bizcity-platform schema/verification-run/ (bizcity_verification_run@1 0.1.0-draft) — KHÔNG sửa tay.
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P1 — bản ghim của chuẩn (ADR-0016 Q-EL-4): nguồn chuẩn là bizcity-platform; băm = sha256 của JSON chuẩn hoá (bỏ $comment, khoá sắp xếp).

/**
 * Identity of the pinned verification-run standard: id, version and source in bizcity-platform.
 * @bizcity-role TST CTR
 */
export const VR_STANDARD = { id: 'bizcity_verification_run@1', version: "0.1.0-draft", source: 'hoanganh8389/bizcity-platform schema/verification-run/' } as const;
/**
 * SHA-256 of the canonical pinned schema, to detect drift from bizcity-platform.
 * @bizcity-role TST CTR
 */
export const VR_SCHEMA_SHA256 = 'sha256:4dbf789e8907dc544402d4e6be22543251fbd3d6346997684ccc2989d05769df';
/**
 * SHA-256 of the canonical pinned test vectors.
 * @bizcity-role TST CTR
 */
export const VR_VECTORS_SHA256 = 'sha256:c5d73248b75507ddeb1293dac9608a1aae09ec13c6431b92b2458684005e89fd';
/**
 * Pinned JSON Schema of `bizcity_verification_run@1`, copied from bizcity-platform.
 * @bizcity-role TST CTR
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const VR_SCHEMA: any = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://bizcity.vn/schema/verification-run/verification-run.schema.json",
  "title": "bizcity_verification_run@1 — một lượt kiểm chứng (Evidence Ledger, máy đọc)",
  "$ref": "#/$defs/run",
  "$defs": {
    "schemaId": {
      "const": "bizcity_verification_run@1"
    },
    "runId": {
      "type": "string",
      "pattern": "^[0-9]{8}T[0-9]{9}Z-[0-9a-f]{16}$"
    },
    "slug": {
      "type": "string",
      "pattern": "^[a-z][a-z0-9-]{1,49}$"
    },
    "dateTime": {
      "type": "string",
      "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,3})?Z$"
    },
    "sha256": {
      "type": "string",
      "pattern": "^sha256:[0-9a-f]{64}$"
    },
    "commit": {
      "type": "string",
      "pattern": "^[0-9a-f]{40}$"
    },
    "text": {
      "type": "string",
      "minLength": 1,
      "maxLength": 400
    },
    "count": {
      "type": "integer",
      "minimum": 0
    },
    "relPath": {
      "type": "string",
      "pattern": "^(?![/\\\\])(?![A-Za-z]:)(?!.*(^|[/\\\\])\\.\\.([/\\\\]|$))[A-Za-z0-9._/-]{1,200}$"
    },
    "status": {
      "enum": [
        "PASS",
        "FAIL",
        "SKIPPED",
        "BLOCKED",
        "UNKNOWN",
        "TIMEOUT",
        "ABORTED",
        "ERROR"
      ]
    },
    "scope": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "mode"
      ],
      "properties": {
        "mode": {
          "enum": [
            "full",
            "partial"
          ]
        },
        "name": {
          "$ref": "#/$defs/text"
        },
        "checks": {
          "type": "array",
          "items": { // ranh-gioi: bỏ qua R-BANG — từ khoá JSON Schema, không phải bảng
            "$ref": "#/$defs/text"
          },
          "uniqueItems": true,
          "maxItems": 500
        },
        "filter": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 400
        }
      }
    },
    "source": {
      "type": "object",
      "additionalProperties": false,
      "required": [],
      "properties": {
        "commit": {
          "anyOf": [
            {
              "$ref": "#/$defs/commit"
            },
            {
              "type": "null"
            }
          ]
        },
        "dirty": {
          "type": [
            "boolean",
            "null"
          ]
        },
        "source_digest": {
          "anyOf": [
            {
              "$ref": "#/$defs/sha256"
            },
            {
              "type": "null"
            }
          ]
        },
        "lock_digest": {
          "anyOf": [
            {
              "$ref": "#/$defs/sha256"
            },
            {
              "type": "null"
            }
          ]
        },
        "artifact_digest": {
          "anyOf": [
            {
              "$ref": "#/$defs/sha256"
            },
            {
              "type": "null"
            }
          ]
        },
        "core_version": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 60
        },
        "app_version": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 60
        }
      }
    },
    "recipe": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "command"
      ],
      "properties": {
        "command": {
          "type": "array",
          "minItems": 1,
          "maxItems": 60,
          "items": { // ranh-gioi: bỏ qua R-BANG — từ khoá JSON Schema, không phải bảng
            "type": "string",
            "maxLength": 400
          }
        },
        "config_digest": {
          "anyOf": [
            {
              "$ref": "#/$defs/sha256"
            },
            {
              "type": "null"
            }
          ]
        },
        "test_digest": {
          "anyOf": [
            {
              "$ref": "#/$defs/sha256"
            },
            {
              "type": "null"
            }
          ]
        },
        "fixture_digest": {
          "anyOf": [
            {
              "$ref": "#/$defs/sha256"
            },
            {
              "type": "null"
            }
          ]
        },
        "missing": {
          "type": "array",
          "items": { // ranh-gioi: bỏ qua R-BANG — từ khoá JSON Schema, không phải bảng
            "$ref": "#/$defs/text"
          },
          "uniqueItems": true
        }
      }
    },
    "environment": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "type"
      ],
      "properties": {
        "type": {
          "enum": [
            "local",
            "ci"
          ]
        },
        "os": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 40
        },
        "arch": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 20
        },
        "runtime": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 40
        },
        "db_engine": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 40
        },
        "db_version": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 40
        },
        "profile": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 60
        },
        "machine_class": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 80
        },
        "workload": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 200
        }
      }
    },
    "reason": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "code"
      ],
      "properties": {
        "code": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9_]{2,60}$"
        },
        "message": {
          "$ref": "#/$defs/text"
        }
      }
    },
    "counts": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "level",
        "total",
        "passed",
        "failed",
        "skipped"
      ],
      "properties": {
        "level": {
          "enum": [
            "case",
            "file",
            "suite",
            "check"
          ]
        },
        "total": {
          "$ref": "#/$defs/count"
        },
        "passed": {
          "$ref": "#/$defs/count"
        },
        "failed": {
          "$ref": "#/$defs/count"
        },
        "skipped": {
          "$ref": "#/$defs/count"
        },
        "todo": {
          "$ref": "#/$defs/count"
        },
        "cancelled": {
          "$ref": "#/$defs/count"
        }
      }
    },
    "metric": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "key",
        "value",
        "unit",
        "direction"
      ],
      "properties": {
        "key": {
          "type": "string",
          "pattern": "^[a-z][a-zA-Z0-9_.:-]{1,80}$"
        },
        "value": {
          "type": [
            "number",
            "null"
          ]
        },
        "unit": {
          "type": "string",
          "pattern": "^[a-zA-Z%/_]{1,16}$"
        },
        "direction": {
          "enum": [
            "higher",
            "lower",
            "bounded"
          ]
        },
        "profile": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 120
        },
        "sample_count": {
          "anyOf": [
            {
              "$ref": "#/$defs/count"
            },
            {
              "type": "null"
            }
          ]
        },
        "stats": {
          "type": "object",
          "additionalProperties": {
            "type": [
              "number",
              "null"
            ]
          }
        }
      }
    },
    "artifact": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "path",
        "media_type",
        "sha256",
        "bytes",
        "visibility",
        "availability"
      ],
      "properties": {
        "path": {
          "$ref": "#/$defs/relPath"
        },
        "media_type": {
          "type": "string",
          "pattern": "^[a-z]+/[a-z0-9.+-]+$"
        },
        "sha256": {
          "$ref": "#/$defs/sha256"
        },
        "bytes": {
          "$ref": "#/$defs/count"
        },
        "visibility": {
          "enum": [
            "private",
            "internal",
            "public"
          ]
        },
        "availability": {
          "enum": [
            "present",
            "expired",
            "deleted"
          ]
        }
      }
    },
    "relations": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "parent_run_id": {
          "anyOf": [
            {
              "$ref": "#/$defs/runId"
            },
            {
              "type": "null"
            }
          ]
        },
        "retry_of": {
          "anyOf": [
            {
              "$ref": "#/$defs/runId"
            },
            {
              "type": "null"
            }
          ]
        },
        "comparison_run_id": {
          "anyOf": [
            {
              "$ref": "#/$defs/runId"
            },
            {
              "type": "null"
            }
          ]
        },
        "supersedes": {
          "anyOf": [
            {
              "$ref": "#/$defs/runId"
            },
            {
              "type": "null"
            }
          ]
        },
        "failure_refs": {
          "type": "array",
          "items": { // ranh-gioi: bỏ qua R-BANG — từ khoá JSON Schema, không phải bảng
            "type": "string",
            "pattern": "^[A-Za-z][A-Za-z0-9-]{0,20}-[0-9]{1,5}$"
          },
          "uniqueItems": true
        },
        "capability_refs": {
          "type": "array",
          "items": { // ranh-gioi: bỏ qua R-BANG — từ khoá JSON Schema, không phải bảng
            "type": "string",
            "pattern": "^cll:[0-9]{4,}$"
          },
          "uniqueItems": true
        }
      }
    },
    "provenance": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "type",
        "tool",
        "tool_version"
      ],
      "properties": {
        "type": {
          "enum": [
            "machine",
            "manual",
            "imported"
          ]
        },
        "tool": {
          "type": "string",
          "pattern": "^[a-z@][a-z0-9@/._-]{1,80}$"
        },
        "tool_version": {
          "type": "string",
          "maxLength": 40
        },
        "ci_run_ref": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 200
        }
      }
    },
    "passNeedsProof": {
      "$comment": "R-VR-3: PASS chỉ khi máy chạy thật, có commit, có giờ kết thúc + thời lượng, mã thoát 0; có counts thì failed = 0. Không PASS thì không ràng buộc thêm.",
      "anyOf": [
        {
          "properties": {
            "status": {
              "not": {
                "const": "PASS"
              }
            }
          }
        },
        {
          "required": [
            "finished_at",
            "duration_ms",
            "exit_code"
          ],
          "properties": {
            "provenance": {
              "properties": {
                "type": {
                  "const": "machine"
                }
              }
            },
            "source": {
              "required": [
                "commit"
              ],
              "properties": {
                "commit": {
                  "$ref": "#/$defs/commit"
                }
              }
            },
            "finished_at": {
              "$ref": "#/$defs/dateTime"
            },
            "duration_ms": {
              "$ref": "#/$defs/count"
            },
            "exit_code": {
              "const": 0
            },
            "counts": {
              "anyOf": [
                {
                  "type": "null"
                },
                {
                  "properties": {
                    "failed": {
                      "const": 0
                    }
                  }
                }
              ]
            }
          }
        }
      ]
    },
    "failNeedsReason": {
      "$comment": "R-VR-4: FAIL / SKIPPED / BLOCKED / UNKNOWN / TIMEOUT / ABORTED / ERROR phải có reason có mã.",
      "anyOf": [
        {
          "properties": {
            "status": {
              "const": "PASS"
            }
          }
        },
        {
          "required": [
            "reason"
          ],
          "properties": {
            "reason": {
              "$ref": "#/$defs/reason"
            }
          }
        }
      ]
    },
    "run": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "schema",
        "run_id",
        "repo",
        "scope",
        "kind",
        "runner",
        "source",
        "recipe",
        "environment",
        "status",
        "metrics",
        "artifacts",
        "relations",
        "provenance"
      ],
      "allOf": [
        {
          "$ref": "#/$defs/passNeedsProof"
        },
        {
          "$ref": "#/$defs/failNeedsReason"
        }
      ],
      "properties": {
        "schema": {
          "$ref": "#/$defs/schemaId"
        },
        "run_id": {
          "$ref": "#/$defs/runId"
        },
        "repo": {
          "$ref": "#/$defs/slug"
        },
        "app_id": {
          "anyOf": [
            {
              "$ref": "#/$defs/slug"
            },
            {
              "type": "null"
            }
          ]
        },
        "scope": {
          "$ref": "#/$defs/scope"
        },
        "kind": {
          "enum": [
            "test",
            "checker",
            "trust",
            "benchmark",
            "conformance",
            "smoke",
            "acceptance",
            "recovery"
          ]
        },
        "runner": {
          "type": "string",
          "pattern": "^[a-z@][a-z0-9@/._:-]{1,80}$"
        },
        "runner_version": {
          "type": [
            "string",
            "null"
          ],
          "maxLength": 40
        },
        "source": {
          "$ref": "#/$defs/source"
        },
        "recipe": {
          "$ref": "#/$defs/recipe"
        },
        "environment": {
          "$ref": "#/$defs/environment"
        },
        "started_at": {
          "anyOf": [
            {
              "$ref": "#/$defs/dateTime"
            },
            {
              "type": "null"
            }
          ]
        },
        "finished_at": {
          "anyOf": [
            {
              "$ref": "#/$defs/dateTime"
            },
            {
              "type": "null"
            }
          ]
        },
        "duration_ms": {
          "anyOf": [
            {
              "$ref": "#/$defs/count"
            },
            {
              "type": "null"
            }
          ]
        },
        "status": {
          "$ref": "#/$defs/status"
        },
        "exit_code": {
          "type": [
            "integer",
            "null"
          ]
        },
        "reason": {
          "anyOf": [
            {
              "$ref": "#/$defs/reason"
            },
            {
              "type": "null"
            }
          ]
        },
        "counts": {
          "anyOf": [
            {
              "$ref": "#/$defs/counts"
            },
            {
              "type": "null"
            }
          ]
        },
        "metrics": {
          "type": "array",
          "items": { // ranh-gioi: bỏ qua R-BANG — từ khoá JSON Schema, không phải bảng
            "$ref": "#/$defs/metric"
          },
          "maxItems": 500
        },
        "artifacts": {
          "type": "array",
          "items": { // ranh-gioi: bỏ qua R-BANG — từ khoá JSON Schema, không phải bảng
            "$ref": "#/$defs/artifact"
          },
          "maxItems": 200
        },
        "relations": {
          "$ref": "#/$defs/relations"
        },
        "provenance": {
          "$ref": "#/$defs/provenance"
        }
      }
    }
  }
};
/**
 * Pinned test vectors of `bizcity_verification_run@1`, used to check the validator.
 * @bizcity-role TST CTR
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const VR_VECTORS: any = {
  "bases": {
    "pass": {
      "schema": "bizcity_verification_run@1",
      "run_id": "20261207T101500123Z-0123456789abcdef",
      "repo": "open-silk",
      "app_id": null,
      "scope": {
        "mode": "full",
        "name": "pnpm test",
        "checks": [],
        "filter": null
      },
      "kind": "test",
      "runner": "node:test",
      "runner_version": "24.15.0",
      "source": {
        "commit": "0123456789abcdef0123456789abcdef01234567",
        "dirty": false,
        "source_digest": "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "lock_digest": null,
        "artifact_digest": null,
        "core_version": "0.8.0-beta.10",
        "app_version": null
      },
      "recipe": {
        "command": [
          "node",
          "--test",
          "packages/platform/test/*.test.mjs"
        ],
        "config_digest": null,
        "test_digest": null,
        "fixture_digest": null,
        "missing": [
          "fixture_digest"
        ]
      },
      "environment": {
        "type": "local",
        "os": "win32",
        "arch": "x64",
        "runtime": "node 24.15.0",
        "db_engine": "postgresql",
        "db_version": "16",
        "profile": "test",
        "machine_class": null,
        "workload": null
      },
      "started_at": "2026-12-07T10:15:00.123Z",
      "finished_at": "2026-12-07T10:16:40.000Z",
      "duration_ms": 99877,
      "status": "PASS",
      "exit_code": 0,
      "reason": null,
      "counts": {
        "level": "case",
        "total": 10,
        "passed": 9,
        "failed": 0,
        "skipped": 1,
        "todo": 0,
        "cancelled": 0
      },
      "metrics": [],
      "artifacts": [
        {
          "path": "artifacts/junit.xml",
          "media_type": "application/xml",
          "sha256": "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          "bytes": 2048,
          "visibility": "private",
          "availability": "present"
        }
      ],
      "relations": {
        "parent_run_id": null,
        "retry_of": null,
        "comparison_run_id": null,
        "supersedes": null,
        "failure_refs": [],
        "capability_refs": []
      },
      "provenance": {
        "type": "machine",
        "tool": "@bizcity/testing",
        "tool_version": "0.8.0-beta.10",
        "ci_run_ref": null
      }
    }
  },
  "cases": [
    {
      "name": "PASS đầy đủ",
      "base": "pass",
      "patch": {},
      "valid": true
    },
    {
      "name": "FAIL có lý do, có ca hỏng",
      "base": "pass",
      "patch": {
        "status": "FAIL",
        "exit_code": 1,
        "reason": {
          "code": "TESTS_FAILED",
          "message": "2 ca không đạt"
        },
        "counts": {
          "passed": 7,
          "failed": 2
        }
      },
      "valid": true
    },
    {
      "name": "TIMEOUT chưa có giờ kết thúc",
      "base": "pass",
      "patch": {
        "status": "TIMEOUT",
        "exit_code": null,
        "finished_at": null,
        "duration_ms": null,
        "counts": null,
        "reason": {
          "code": "RUNNER_TIMEOUT"
        }
      },
      "valid": true
    },
    {
      "name": "ABORTED suy ra lúc khởi động lại",
      "base": "pass",
      "patch": {
        "status": "ABORTED",
        "exit_code": null,
        "finished_at": null,
        "duration_ms": null,
        "counts": null,
        "reason": {
          "code": "RUN_ABANDONED",
          "message": "còn running.json, không có manifest"
        }
      },
      "valid": true
    },
    {
      "name": "bằng chứng tay: UNKNOWN, provenance manual",
      "base": "pass",
      "patch": {
        "status": "UNKNOWN",
        "reason": {
          "code": "MANUAL_RECORD"
        },
        "provenance": {
          "type": "manual"
        }
      },
      "valid": true
    },
    {
      "name": "benchmark có số đo + profile",
      "base": "pass",
      "patch": {
        "kind": "benchmark",
        "runner": "do-hieu-nang",
        "counts": null,
        "metrics": [
          {
            "key": "bootstrapMs",
            "value": 812,
            "unit": "ms",
            "direction": "lower",
            "profile": "tarball-app production win32",
            "sample_count": 3,
            "stats": {
              "median": 812,
              "min": 790,
              "max": 845
            }
          }
        ]
      },
      "valid": true
    },
    {
      "name": "chạy lại: retry_of trỏ lượt khác",
      "base": "pass",
      "patch": {
        "relations": {
          "retry_of": "20261207T101000000Z-fedcba9876543210",
          "failure_refs": [
            "L-189"
          ]
        }
      },
      "valid": true
    },
    {
      "name": "giá trị số đo chưa biết là null (không phải 0)",
      "base": "pass",
      "patch": {
        "kind": "benchmark",
        "counts": null,
        "metrics": [
          {
            "key": "p95Ms",
            "value": null,
            "unit": "ms",
            "direction": "lower",
            "profile": null,
            "sample_count": null
          }
        ]
      },
      "valid": true
    },
    {
      "name": "sai schema id",
      "base": "pass",
      "patch": {
        "schema": "bizcity_evidence@1"
      },
      "valid": false,
      "rule": "schema"
    },
    {
      "name": "run_id chứa đường dẫn",
      "base": "pass",
      "patch": {
        "run_id": "C:/runs/1"
      },
      "valid": false,
      "rule": "schema"
    },
    {
      "name": "thiếu status",
      "base": "pass",
      "patch": {
        "status": null
      },
      "valid": false,
      "rule": "schema"
    },
    {
      "name": "trạng thái lạ RUNNING trong manifest",
      "base": "pass",
      "patch": {
        "status": "RUNNING"
      },
      "valid": false,
      "rule": "schema"
    },
    {
      "name": "số ca âm",
      "base": "pass",
      "patch": {
        "counts": {
          "skipped": -1,
          "total": 8
        }
      },
      "valid": false,
      "rule": "schema"
    },
    {
      "name": "thiếu provenance",
      "base": "pass",
      "patch": {
        "provenance": null
      },
      "valid": false,
      "rule": "schema"
    },
    {
      "name": "thuộc tính lạ",
      "base": "pass",
      "patch": {
        "env_raw": {
          "DATABASE_URL": "x"
        }
      },
      "valid": false,
      "rule": "schema"
    },
    {
      "name": "PASS mà thoát khác 0",
      "base": "pass",
      "patch": {
        "exit_code": 1
      },
      "valid": false,
      "rule": "R-VR-3"
    },
    {
      "name": "PASS mà có ca hỏng",
      "base": "pass",
      "patch": {
        "counts": {
          "passed": 8,
          "failed": 1
        }
      },
      "valid": false,
      "rule": "R-VR-3"
    },
    {
      "name": "PASS mà không có commit",
      "base": "pass",
      "patch": {
        "source": {
          "commit": null
        }
      },
      "valid": false,
      "rule": "R-VR-3"
    },
    {
      "name": "PASS từ bằng chứng tay",
      "base": "pass",
      "patch": {
        "provenance": {
          "type": "manual"
        }
      },
      "valid": false,
      "rule": "R-VR-3"
    },
    {
      "name": "PASS chưa kết thúc",
      "base": "pass",
      "patch": {
        "finished_at": null,
        "duration_ms": null
      },
      "valid": false,
      "rule": "R-VR-3"
    },
    {
      "name": "FAIL không có lý do",
      "base": "pass",
      "patch": {
        "status": "FAIL",
        "exit_code": 1,
        "counts": {
          "passed": 8,
          "failed": 1
        }
      },
      "valid": false,
      "rule": "R-VR-4"
    },
    {
      "name": "kết thúc trước khi bắt đầu",
      "base": "pass",
      "patch": {
        "finished_at": "2026-12-07T10:14:00.000Z"
      },
      "valid": false,
      "rule": "R-VR-6"
    },
    {
      "name": "tổng số ca không khớp",
      "base": "pass",
      "patch": {
        "counts": {
          "total": 12
        }
      },
      "valid": false,
      "rule": "R-VR-7"
    },
    {
      "name": "run_id không khớp giờ bắt đầu",
      "base": "pass",
      "patch": {
        "run_id": "20261207T111500123Z-0123456789abcdef"
      },
      "valid": false,
      "rule": "R-VR-8"
    },
    {
      "name": "lệnh lộ DSN có mật khẩu",
      "base": "pass",
      "patch": {
        "recipe": {
          "command": [
            "psql",
            "postgres://user:secret@db.example:5432/x"
          ]
        }
      },
      "valid": false,
      "rule": "R-VR-9"
    },
    {
      "name": "lệnh lộ token",
      "base": "pass",
      "patch": {
        "recipe": {
          "command": [
            "env",
            "GITHUB_TOKEN=ghp_abc123",
            "node",
            "x.mjs"
          ]
        }
      },
      "valid": false,
      "rule": "R-VR-9"
    },
    {
      "name": "lệnh lộ đường dẫn máy Windows",
      "base": "pass",
      "patch": {
        "recipe": {
          "command": [
            "node",
            "C:\\Users\\dev\\repo\\x.mjs"
          ]
        }
      },
      "valid": false,
      "rule": "R-VR-9"
    },
    {
      "name": "lý do lộ đường dẫn máy POSIX",
      "base": "pass",
      "patch": {
        "status": "ERROR",
        "exit_code": 2,
        "reason": {
          "code": "TOOL_ERROR",
          "message": "không đọc được /home/dev/repo/x"
        }
      },
      "valid": false,
      "rule": "R-VR-9"
    },
    {
      "name": "artifact thoát thư mục lượt",
      "base": "pass",
      "patch": {
        "artifacts": [
          {
            "path": "../../etc/passwd",
            "media_type": "text/plain",
            "sha256": "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            "bytes": 1,
            "visibility": "private",
            "availability": "present"
          }
        ]
      },
      "valid": false,
      "rule": "schema"
    },
    {
      "name": "artifact đường dẫn tuyệt đối",
      "base": "pass",
      "patch": {
        "artifacts": [
          {
            "path": "/tmp/junit.xml",
            "media_type": "application/xml",
            "sha256": "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            "bytes": 1,
            "visibility": "private",
            "availability": "present"
          }
        ]
      },
      "valid": false,
      "rule": "schema"
    },
    {
      "name": "chạy lại trỏ chính nó",
      "base": "pass",
      "patch": {
        "relations": {
          "retry_of": "20261207T101500123Z-0123456789abcdef"
        }
      },
      "valid": false,
      "rule": "R-VR-10"
    },
    {
      "name": "hai artifact trùng đường dẫn",
      "base": "pass",
      "patch": {
        "artifacts": [
          {
            "path": "artifacts/a.json",
            "media_type": "application/json",
            "sha256": "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            "bytes": 1,
            "visibility": "private",
            "availability": "present"
          },
          {
            "path": "artifacts/a.json",
            "media_type": "application/json",
            "sha256": "sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
            "bytes": 2,
            "visibility": "private",
            "availability": "present"
          }
        ]
      },
      "valid": false,
      "rule": "R-VR-11"
    }
  ]
};
