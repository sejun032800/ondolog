/**
 * 2.0-A2 ⑨ 견본 표의 기대값 - `__tests__/engine/m20a2League.test.ts` "⑨ 견본 표"가 엔진으로 다시 계산해 이 값과 대조한다(R159-4: 견본을 저장소에 남긴다).
 * 입력 = `leagueFixtures.ts` `SAMPLE_DIALOGUE_TYPES`(합성) · 두 사람 `LEAGUE_PEOPLE` · 계수 = `LEAGUE_V0_PROPOSAL`(⑨ 승인 전 안) · 규준 `norm-synthetic-v3`.
 * `prior` = 채팅 반영 전(사전값) · `rows[]` = 같은 주간 지표를 n주(1~4) 관측한 마지막 주의 PUS · EMP · OVR(관측 표 밖 스탯은 사전값 그대로).
 * 다시 만들기: `PRINT_LEAGUE_TABLE=1 npx jest --watchAll=false __tests__/engine/m20a2League.test.ts -t "견본 표"`
 */
export const SAMPLE_TABLE_EXPECTED = {
  "prior": {
    "a": {
      "pus": 80,
      "emp": 45,
      "att": 34,
      "def": 69,
      "tac": 36,
      "rea": 59,
      "ovr": 110
    },
    "b": {
      "pus": 17,
      "emp": 41,
      "att": 25,
      "def": 42,
      "tac": 61,
      "rea": 58,
      "ovr": 40
    }
  },
  "rows": [
    {
      "id": "T1",
      "n": 1,
      "a": {
        "pus": 72,
        "emp": 54,
        "ovr": 110
      },
      "b": {
        "pus": 26,
        "emp": 51,
        "ovr": 56
      }
    },
    {
      "id": "T1",
      "n": 2,
      "a": {
        "pus": 68,
        "emp": 60,
        "ovr": 116
      },
      "b": {
        "pus": 31,
        "emp": 57,
        "ovr": 72
      }
    },
    {
      "id": "T1",
      "n": 3,
      "a": {
        "pus": 65,
        "emp": 64,
        "ovr": 116
      },
      "b": {
        "pus": 34,
        "emp": 61,
        "ovr": 76
      }
    },
    {
      "id": "T1",
      "n": 4,
      "a": {
        "pus": 63,
        "emp": 67,
        "ovr": 116
      },
      "b": {
        "pus": 36,
        "emp": 64,
        "ovr": 79
      }
    },
    {
      "id": "T2",
      "n": 1,
      "a": {
        "pus": 83,
        "emp": 52,
        "ovr": 120
      },
      "b": {
        "pus": 15,
        "emp": 45,
        "ovr": 40
      }
    },
    {
      "id": "T2",
      "n": 2,
      "a": {
        "pus": 85,
        "emp": 57,
        "ovr": 120
      },
      "b": {
        "pus": 13,
        "emp": 47,
        "ovr": 40
      }
    },
    {
      "id": "T2",
      "n": 3,
      "a": {
        "pus": 86,
        "emp": 60,
        "ovr": 120
      },
      "b": {
        "pus": 13,
        "emp": 49,
        "ovr": 40
      }
    },
    {
      "id": "T2",
      "n": 4,
      "a": {
        "pus": 87,
        "emp": 62,
        "ovr": 120
      },
      "b": {
        "pus": 12,
        "emp": 51,
        "ovr": 40
      }
    },
    {
      "id": "T3",
      "n": 1,
      "a": {
        "pus": 72,
        "emp": 42,
        "ovr": 98
      },
      "b": {
        "pus": 26,
        "emp": 38,
        "ovr": 40
      }
    },
    {
      "id": "T3",
      "n": 2,
      "a": {
        "pus": 68,
        "emp": 39,
        "ovr": 93
      },
      "b": {
        "pus": 31,
        "emp": 35,
        "ovr": 41
      }
    },
    {
      "id": "T3",
      "n": 3,
      "a": {
        "pus": 65,
        "emp": 38,
        "ovr": 89
      },
      "b": {
        "pus": 34,
        "emp": 34,
        "ovr": 43
      }
    },
    {
      "id": "T3",
      "n": 4,
      "a": {
        "pus": 63,
        "emp": 37,
        "ovr": 87
      },
      "b": {
        "pus": 36,
        "emp": 33,
        "ovr": 43
      }
    },
    {
      "id": "T4",
      "n": 1,
      "a": {
        "pus": 68,
        "emp": 57,
        "ovr": 110
      },
      "b": {
        "pus": 30,
        "emp": 54,
        "ovr": 71
      }
    },
    {
      "id": "T4",
      "n": 2,
      "a": {
        "pus": 61,
        "emp": 65,
        "ovr": 110
      },
      "b": {
        "pus": 37,
        "emp": 62,
        "ovr": 79
      }
    },
    {
      "id": "T4",
      "n": 3,
      "a": {
        "pus": 56,
        "emp": 70,
        "ovr": 110
      },
      "b": {
        "pus": 42,
        "emp": 68,
        "ovr": 86
      }
    },
    {
      "id": "T4",
      "n": 4,
      "a": {
        "pus": 53,
        "emp": 74,
        "ovr": 111
      },
      "b": {
        "pus": 46,
        "emp": 72,
        "ovr": 91
      }
    },
    {
      "id": "T5",
      "n": 1,
      "a": {
        "pus": 77,
        "emp": 37,
        "ovr": 98
      },
      "b": {
        "pus": 21,
        "emp": 34,
        "ovr": 40
      }
    },
    {
      "id": "T5",
      "n": 2,
      "a": {
        "pus": 75,
        "emp": 33,
        "ovr": 93
      },
      "b": {
        "pus": 24,
        "emp": 29,
        "ovr": 40
      }
    },
    {
      "id": "T5",
      "n": 3,
      "a": {
        "pus": 73,
        "emp": 29,
        "ovr": 88
      },
      "b": {
        "pus": 25,
        "emp": 26,
        "ovr": 40
      }
    },
    {
      "id": "T5",
      "n": 4,
      "a": {
        "pus": 72,
        "emp": 27,
        "ovr": 87
      },
      "b": {
        "pus": 26,
        "emp": 24,
        "ovr": 40
      }
    },
    {
      "id": "T6",
      "n": 1,
      "a": {
        "pus": 64,
        "emp": 46,
        "ovr": 96
      },
      "b": {
        "pus": 34,
        "emp": 46,
        "ovr": 64
      }
    },
    {
      "id": "T6",
      "n": 2,
      "a": {
        "pus": 54,
        "emp": 47,
        "ovr": 88
      },
      "b": {
        "pus": 44,
        "emp": 49,
        "ovr": 75
      }
    },
    {
      "id": "T6",
      "n": 3,
      "a": {
        "pus": 48,
        "emp": 48,
        "ovr": 85
      },
      "b": {
        "pus": 51,
        "emp": 51,
        "ovr": 81
      }
    },
    {
      "id": "T6",
      "n": 4,
      "a": {
        "pus": 43,
        "emp": 48,
        "ovr": 81
      },
      "b": {
        "pus": 56,
        "emp": 52,
        "ovr": 85
      }
    }
  ]
}
