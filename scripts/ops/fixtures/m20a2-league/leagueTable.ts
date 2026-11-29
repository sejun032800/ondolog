/**
 * 2.0-A2 ⑨ 견본 표의 기대값 - `__tests__/engine/m20a2League.test.ts` "⑨ 견본 표"가 엔진으로 다시 계산해 이 값과 대조한다(R159-4: 견본을 저장소에 남긴다).
 * 입력 = `leagueFixtures.ts` `SAMPLE_DIALOGUE_TYPES`(합성) · 두 사람 `LEAGUE_PEOPLE` · 계수 = `LEAGUE_V0`(R161-4 승인) · 규준 `norm-synthetic-v3`.
 * `prior` = 채팅 반영 전(사전값) · `rows[]` = 같은 주간 지표를 n주(1~4) 관측한 마지막 주의 PUS · EMP · 사전값 대비 ▲▼ · OVR(R161-5 사전값 고정 - 관측 표 밖 스탯은 사전값 그대로).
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
        "ovr": 110,
        "pusDelta": -8,
        "empDelta": 9
      },
      "b": {
        "pus": 26,
        "emp": 51,
        "ovr": 40,
        "pusDelta": 9,
        "empDelta": 10
      }
    },
    {
      "id": "T1",
      "n": 2,
      "a": {
        "pus": 68,
        "emp": 60,
        "ovr": 110,
        "pusDelta": -12,
        "empDelta": 15
      },
      "b": {
        "pus": 31,
        "emp": 57,
        "ovr": 40,
        "pusDelta": 14,
        "empDelta": 16
      }
    },
    {
      "id": "T1",
      "n": 3,
      "a": {
        "pus": 65,
        "emp": 64,
        "ovr": 110,
        "pusDelta": -15,
        "empDelta": 19
      },
      "b": {
        "pus": 34,
        "emp": 61,
        "ovr": 40,
        "pusDelta": 17,
        "empDelta": 20
      }
    },
    {
      "id": "T1",
      "n": 4,
      "a": {
        "pus": 63,
        "emp": 67,
        "ovr": 110,
        "pusDelta": -17,
        "empDelta": 22
      },
      "b": {
        "pus": 36,
        "emp": 65,
        "ovr": 40,
        "pusDelta": 19,
        "empDelta": 24
      }
    },
    {
      "id": "T2",
      "n": 1,
      "a": {
        "pus": 83,
        "emp": 50,
        "ovr": 110,
        "pusDelta": 3,
        "empDelta": 5
      },
      "b": {
        "pus": 15,
        "emp": 46,
        "ovr": 40,
        "pusDelta": -2,
        "empDelta": 5
      }
    },
    {
      "id": "T2",
      "n": 2,
      "a": {
        "pus": 85,
        "emp": 52,
        "ovr": 110,
        "pusDelta": 5,
        "empDelta": 7
      },
      "b": {
        "pus": 13,
        "emp": 50,
        "ovr": 40,
        "pusDelta": -4,
        "empDelta": 9
      }
    },
    {
      "id": "T2",
      "n": 3,
      "a": {
        "pus": 86,
        "emp": 54,
        "ovr": 110,
        "pusDelta": 6,
        "empDelta": 9
      },
      "b": {
        "pus": 13,
        "emp": 52,
        "ovr": 40,
        "pusDelta": -4,
        "empDelta": 11
      }
    },
    {
      "id": "T2",
      "n": 4,
      "a": {
        "pus": 87,
        "emp": 56,
        "ovr": 110,
        "pusDelta": 7,
        "empDelta": 11
      },
      "b": {
        "pus": 12,
        "emp": 54,
        "ovr": 40,
        "pusDelta": -5,
        "empDelta": 13
      }
    },
    {
      "id": "T3",
      "n": 1,
      "a": {
        "pus": 72,
        "emp": 41,
        "ovr": 110,
        "pusDelta": -8,
        "empDelta": -4
      },
      "b": {
        "pus": 26,
        "emp": 38,
        "ovr": 40,
        "pusDelta": 9,
        "empDelta": -3
      }
    },
    {
      "id": "T3",
      "n": 2,
      "a": {
        "pus": 68,
        "emp": 39,
        "ovr": 110,
        "pusDelta": -12,
        "empDelta": -6
      },
      "b": {
        "pus": 31,
        "emp": 36,
        "ovr": 40,
        "pusDelta": 14,
        "empDelta": -5
      }
    },
    {
      "id": "T3",
      "n": 3,
      "a": {
        "pus": 65,
        "emp": 37,
        "ovr": 110,
        "pusDelta": -15,
        "empDelta": -8
      },
      "b": {
        "pus": 34,
        "emp": 35,
        "ovr": 40,
        "pusDelta": 17,
        "empDelta": -6
      }
    },
    {
      "id": "T3",
      "n": 4,
      "a": {
        "pus": 63,
        "emp": 36,
        "ovr": 110,
        "pusDelta": -17,
        "empDelta": -9
      },
      "b": {
        "pus": 36,
        "emp": 34,
        "ovr": 40,
        "pusDelta": 19,
        "empDelta": -7
      }
    },
    {
      "id": "T4",
      "n": 1,
      "a": {
        "pus": 68,
        "emp": 57,
        "ovr": 110,
        "pusDelta": -12,
        "empDelta": 12
      },
      "b": {
        "pus": 30,
        "emp": 54,
        "ovr": 40,
        "pusDelta": 13,
        "empDelta": 13
      }
    },
    {
      "id": "T4",
      "n": 2,
      "a": {
        "pus": 61,
        "emp": 65,
        "ovr": 110,
        "pusDelta": -19,
        "empDelta": 20
      },
      "b": {
        "pus": 37,
        "emp": 62,
        "ovr": 40,
        "pusDelta": 20,
        "empDelta": 21
      }
    },
    {
      "id": "T4",
      "n": 3,
      "a": {
        "pus": 56,
        "emp": 70,
        "ovr": 110,
        "pusDelta": -24,
        "empDelta": 25
      },
      "b": {
        "pus": 42,
        "emp": 68,
        "ovr": 40,
        "pusDelta": 25,
        "empDelta": 27
      }
    },
    {
      "id": "T4",
      "n": 4,
      "a": {
        "pus": 53,
        "emp": 74,
        "ovr": 110,
        "pusDelta": -27,
        "empDelta": 29
      },
      "b": {
        "pus": 46,
        "emp": 72,
        "ovr": 40,
        "pusDelta": 29,
        "empDelta": 31
      }
    },
    {
      "id": "T5",
      "n": 1,
      "a": {
        "pus": 77,
        "emp": 37,
        "ovr": 110,
        "pusDelta": -3,
        "empDelta": -8
      },
      "b": {
        "pus": 21,
        "emp": 34,
        "ovr": 40,
        "pusDelta": 4,
        "empDelta": -7
      }
    },
    {
      "id": "T5",
      "n": 2,
      "a": {
        "pus": 75,
        "emp": 32,
        "ovr": 110,
        "pusDelta": -5,
        "empDelta": -13
      },
      "b": {
        "pus": 24,
        "emp": 30,
        "ovr": 40,
        "pusDelta": 7,
        "empDelta": -11
      }
    },
    {
      "id": "T5",
      "n": 3,
      "a": {
        "pus": 73,
        "emp": 29,
        "ovr": 110,
        "pusDelta": -7,
        "empDelta": -16
      },
      "b": {
        "pus": 25,
        "emp": 26,
        "ovr": 40,
        "pusDelta": 8,
        "empDelta": -15
      }
    },
    {
      "id": "T5",
      "n": 4,
      "a": {
        "pus": 72,
        "emp": 26,
        "ovr": 110,
        "pusDelta": -8,
        "empDelta": -19
      },
      "b": {
        "pus": 26,
        "emp": 24,
        "ovr": 40,
        "pusDelta": 9,
        "empDelta": -17
      }
    },
    {
      "id": "T6",
      "n": 1,
      "a": {
        "pus": 64,
        "emp": 47,
        "ovr": 110,
        "pusDelta": -16,
        "empDelta": 2
      },
      "b": {
        "pus": 34,
        "emp": 44,
        "ovr": 40,
        "pusDelta": 17,
        "empDelta": 3
      }
    },
    {
      "id": "T6",
      "n": 2,
      "a": {
        "pus": 54,
        "emp": 49,
        "ovr": 110,
        "pusDelta": -26,
        "empDelta": 4
      },
      "b": {
        "pus": 44,
        "emp": 46,
        "ovr": 40,
        "pusDelta": 27,
        "empDelta": 5
      }
    },
    {
      "id": "T6",
      "n": 3,
      "a": {
        "pus": 48,
        "emp": 50,
        "ovr": 110,
        "pusDelta": -32,
        "empDelta": 5
      },
      "b": {
        "pus": 51,
        "emp": 48,
        "ovr": 40,
        "pusDelta": 34,
        "empDelta": 7
      }
    },
    {
      "id": "T6",
      "n": 4,
      "a": {
        "pus": 43,
        "emp": 51,
        "ovr": 110,
        "pusDelta": -37,
        "empDelta": 6
      },
      "b": {
        "pus": 56,
        "emp": 49,
        "ovr": 40,
        "pusDelta": 39,
        "empDelta": 8
      }
    }
  ]
}
