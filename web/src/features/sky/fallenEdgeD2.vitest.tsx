/**
 * D2 A1 - C03 떨어진 말 스크롤 상자 위 · 아래 끝 가림(ROADMAP r173 R173-4 · 위임 m20-d2). 가짜 데이터(원격 0).
 *  - 글이 그 끝 너머로 더 있을 때만 그 끝을 흐리게 가린다. 맨 끝에 닿으면 그쪽 가림 0 · 스크롤되지 않는 짧은 글은 가림 0(화면 그대로).
 *  - 실제 배치(끝까지 스크롤 · 짧은 글 가림 0)는 smoke `84-e 유성: 줄인 모션` · `84-h 시험판 유성 미리 보기`가 WebKit으로 본다.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FallenWords, fallenEdges } from './Meteor'
import type { MeteorCandidate } from './meteorRules'

afterEach(cleanup)

describe('fallenEdges - 순수 함수', () => {
  it('스크롤되지 않음 = none', () => {
    expect(fallenEdges({ scrollTop: 0, clientHeight: 300, scrollHeight: 300 })).toBe('none')
    expect(fallenEdges({ scrollTop: 0, clientHeight: 300, scrollHeight: 120 })).toBe('none')
    expect(fallenEdges({ scrollTop: 0, clientHeight: 300, scrollHeight: 301 })).toBe('none') // 1px 반올림 여유
  })
  it('맨 위 = 아래만 · 가운데 = 둘 다 · 맨 아래 = 위만', () => {
    expect(fallenEdges({ scrollTop: 0, clientHeight: 300, scrollHeight: 900 })).toBe('bottom')
    expect(fallenEdges({ scrollTop: 200, clientHeight: 300, scrollHeight: 900 })).toBe('both')
    expect(fallenEdges({ scrollTop: 600, clientHeight: 300, scrollHeight: 900 })).toBe('top')
    expect(fallenEdges({ scrollTop: 599.5, clientHeight: 300, scrollHeight: 900 })).toBe('top') // 소수 스크롤 위치
  })
})

const word = (id: string, body: string): MeteorCandidate => ({ id, body, senderId: 'u1', sentAt: '2026-10-03T21:30:00+09:00' })

function sizeBody(el: HTMLElement, scrollHeight: number, clientHeight: number): void {
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => scrollHeight })
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => clientHeight })
}

describe('C03 화면 - data-fade', () => {
  it('짧은 글은 가림 0(지금과 같음)', () => {
    render(<FallenWords coupleId="c1" caught={['w1']} names={{ u1: '서영' }} onClose={() => {}} preset={[word('w1', '보고 싶어')]} />)
    expect(screen.getByTestId('sky-fallen-body').getAttribute('data-fade')).toBe('none')
  })

  it('긴 글은 스크롤하는 동안 끝 가림이 따라 바뀌고 · 글은 자르지 않는다', () => {
    const long = '오늘 하루도 고마웠어 '.repeat(80)
    render(<FallenWords coupleId="c1" caught={['w1']} names={{ u1: '서영' }} onClose={() => {}} preset={[word('w1', long)]} />)
    const body = screen.getByTestId('sky-fallen-body')
    sizeBody(body, 2400, 400)
    body.scrollTop = 0
    fireEvent.scroll(body)
    expect(body.getAttribute('data-fade')).toBe('bottom')
    body.scrollTop = 900
    fireEvent.scroll(body)
    expect(body.getAttribute('data-fade')).toBe('both')
    body.scrollTop = 2000
    fireEvent.scroll(body)
    expect(body.getAttribute('data-fade')).toBe('top')
    expect(screen.getByTestId('sky-fallen-text').textContent).toBe(long)
  })
})
