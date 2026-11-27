# 캐릭터 일러스트 → 게임 에셋 (2026-11-28)

영무 님이 보내준 남/여 검사 일러스트 한 장에서 **캐릭터 선택 카드 그림** ·
**캐릭터 만들기 성별 미리보기** · **체력바 HUD 원형 초상화**를 뽑는 도구입니다.
맵 위를 걷는 도트 캐릭터는 여기서 다루지 않습니다.

1. `cutout.py` — 원본 JPG(흰 배경)에서 흰 종이·뒤에 희미하게 그려진 문양을 지우고 투명 PNG 두 장으로 나눕니다.
   - 남자 = 왼쪽, 여자 = 오른쪽. 두 망토가 닿는 x≈780에서 자르고 잘린 쪽은 부드럽게 흐립니다.
   - 결과: `/workspace/tmp/heroart/male_full.png` · `female_full.png`
   - 원본 경로는 스크립트 안 `SRC` 값입니다(받은 첨부 파일 경로).
2. `build.py` — 투명 PNG에서
   - `public/assets/hero/select-{male,female}.png` — 560×740, 머리 크기·높이를 남녀가 같게 맞춘 카드용 그림
     (캐릭터 선택 카드 `.cs-art`와 캐릭터 만들기 성별 카드 `.gc-art`가 함께 씁니다)
   - `public/assets/hero/face-{male,female}.png` — 300×300, 얼굴 중심 상반신(HUD 원형 프레임용)
   을 만듭니다.

```bash
python3 tools/hero-art/cutout.py
python3 tools/hero-art/build.py
python3 tools/hero-shots.py      # 미리보기 캡처(preview/hero-*.png)
```

필요 패키지: Pillow · numpy · scipy (스크린샷은 Playwright).
