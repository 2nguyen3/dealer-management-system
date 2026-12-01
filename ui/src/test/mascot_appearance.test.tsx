import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../features/authentication/useAuth'
import {
  ASSISTANT_APPEARANCE_KEY,
  assistantAppearance,
  resetAssistantAppearanceForTests,
  setAssistantAppearance,
  useAssistantAppearance,
  type MascotVariant,
} from '../features/chatbot/appearance'
import { AssistantAppearancePicker } from '../features/chatbot/AssistantAppearancePicker'
import { PetMascot, type PetMood } from '../features/chatbot/PetMascot'
import {
  ASSISTANT_KEY,
  assistantPlacement,
  resetAssistantPlacementForTests,
} from '../features/chatbot/preferences'
import { ProfilePage } from '../features/profile/ProfilePage'
import { auth } from './goodsFixtures'

beforeEach(() => {
  localStorage.clear()
  resetAssistantAppearanceForTests()
  resetAssistantPlacementForTests()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('independent assistant appearance storage', () => {
  it('has stable default snapshots and persists partial choices across a reset', () => {
    expect(assistantAppearance()).toEqual({ mascot: 'robot', effects: true })
    expect(assistantAppearance()).toBe(assistantAppearance())
    setAssistantAppearance({ mascot: 'fox' })
    setAssistantAppearance({ effects: false })
    expect(JSON.parse(localStorage.getItem(ASSISTANT_APPEARANCE_KEY)!)).toEqual(
      {
        mascot: 'fox',
        effects: false,
      },
    )
    resetAssistantAppearanceForTests()
    expect(assistantAppearance()).toEqual({ mascot: 'fox', effects: false })
    expect(assistantAppearance()).toBe(assistantAppearance())
  })

  it.each([
    ['not json', { mascot: 'robot', effects: true }],
    ['null', { mascot: 'robot', effects: true }],
    ['[]', { mascot: 'robot', effects: true }],
    ['42', { mascot: 'robot', effects: true }],
    ['"cat"', { mascot: 'robot', effects: true }],
    ['{}', { mascot: 'robot', effects: true }],
    [
      '{"mascot":"dragon","effects":false}',
      { mascot: 'robot', effects: false },
    ],
    ['{"mascot":"cat","effects":"off"}', { mascot: 'cat', effects: true }],
    ['{"mascot":"owl","effects":null}', { mascot: 'owl', effects: true }],
    [
      '{"mascot":"robot","effects":true,"hidden":true}',
      { mascot: 'robot', effects: true },
    ],
  ])('validates stored %s without crashing', (raw, expected) => {
    localStorage.setItem(ASSISTANT_APPEARANCE_KEY, raw)
    expect(assistantAppearance()).toEqual(expected)
    expect(assistantAppearance()).toBe(assistantAppearance())
  })

  it('keeps visibility, side and bottom unchanged when appearance changes', () => {
    const placement = { hidden: true, side: 'start', bottom: 178 }
    const raw = JSON.stringify(placement)
    localStorage.setItem(ASSISTANT_KEY, raw)
    expect(assistantPlacement()).toEqual(placement)
    setAssistantAppearance({ mascot: 'owl', effects: false })
    expect(localStorage.getItem(ASSISTANT_KEY)).toBe(raw)
    expect(assistantPlacement()).toEqual(placement)
    expect(assistantAppearance()).toEqual({ mascot: 'owl', effects: false })
  })

  it('updates subscribers for same-tab changes and cross-tab edits/removal/clear', () => {
    const { result } = renderHook(useAssistantAppearance)
    act(() => setAssistantAppearance({ mascot: 'cat' }))
    expect(result.current).toEqual({ mascot: 'cat', effects: true })
    act(() => {
      localStorage.setItem(
        ASSISTANT_APPEARANCE_KEY,
        '{"mascot":"owl","effects":false}',
      )
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: ASSISTANT_APPEARANCE_KEY,
          storageArea: localStorage,
        }),
      )
    })
    expect(result.current).toEqual({ mascot: 'owl', effects: false })
    act(() => {
      localStorage.removeItem(ASSISTANT_APPEARANCE_KEY)
      window.dispatchEvent(
        new StorageEvent('storage', { key: ASSISTANT_APPEARANCE_KEY }),
      )
    })
    expect(result.current).toEqual({ mascot: 'robot', effects: true })
    act(() => setAssistantAppearance({ mascot: 'fox' }))
    act(() => {
      localStorage.clear()
      window.dispatchEvent(
        new StorageEvent('storage', { key: null, storageArea: localStorage }),
      )
    })
    expect(result.current).toEqual({ mascot: 'robot', effects: true })
  })

  it('ignores unrelated keys and session storage events and cleans up the listener', () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    const { result, unmount } = renderHook(useAssistantAppearance)
    const initial = result.current
    act(() => {
      localStorage.setItem(
        ASSISTANT_APPEARANCE_KEY,
        '{"mascot":"cat","effects":false}',
      )
      window.dispatchEvent(new StorageEvent('storage', { key: ASSISTANT_KEY }))
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: ASSISTANT_APPEARANCE_KEY,
          storageArea: sessionStorage,
        }),
      )
    })
    expect(result.current).toBe(initial)
    unmount()
    expect(remove).toHaveBeenCalledWith('storage', expect.any(Function))
  })

  it('uses defaults when reads are blocked, and retains changes in memory if writes fail', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    const { result } = renderHook(useAssistantAppearance)
    expect(result.current).toEqual({ mascot: 'robot', effects: true })
    act(() => setAssistantAppearance({ mascot: 'fox' }))
    act(() => setAssistantAppearance({ effects: false }))
    expect(result.current).toEqual({ mascot: 'fox', effects: false })
    expect(assistantAppearance()).toBe(result.current)
  })
})

describe('appearance picker', () => {
  it('offers four checked-state radio cards and persists choices without moving the pet', () => {
    localStorage.setItem(
      ASSISTANT_KEY,
      '{"hidden":true,"side":"start","bottom":90}',
    )
    const placement = localStorage.getItem(ASSISTANT_KEY)
    const { container } = render(<AssistantAppearancePicker />)
    expect(screen.getByRole('radiogroup', { name: 'Linh vật' })).toBeTruthy()
    expect(screen.getAllByRole('radio')).toHaveLength(4)
    expect(
      screen.getByRole('radio', { name: 'Robot' }).getAttribute('aria-checked'),
    ).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'Mèo' }))
    expect(
      screen.getByRole('radio', { name: 'Mèo' }).getAttribute('aria-checked'),
    ).toBe('true')
    expect(
      screen.getByRole('radio', { name: 'Robot' }).getAttribute('aria-checked'),
    ).toBe('false')
    expect(assistantAppearance().mascot).toBe('cat')
    fireEvent.click(screen.getByRole('switch', { name: 'Hiệu ứng' }))
    expect(
      screen
        .getByRole('switch', { name: 'Hiệu ứng' })
        .getAttribute('aria-checked'),
    ).toBe('false')
    expect(assistantAppearance()).toEqual({ mascot: 'cat', effects: false })
    expect(container.querySelectorAll('[data-effects="false"]')).toHaveLength(4)
    expect(localStorage.getItem(ASSISTANT_KEY)).toBe(placement)
  })

  it('supports arrow-key selection and restores the stored effects flag in every preview', async () => {
    setAssistantAppearance({ mascot: 'fox', effects: false })
    render(<AssistantAppearancePicker />)
    const user = userEvent.setup()
    act(() => screen.getByRole('radio', { name: 'Cáo' }).focus())
    await user.keyboard('{ArrowRight>}')
    await waitFor(() =>
      expect(
        screen.getByRole('radio', { name: 'Cú' }).getAttribute('aria-checked'),
      ).toBe('true'),
    )
    await user.keyboard('{/ArrowRight}')
    expect(assistantAppearance()).toEqual({ mascot: 'owl', effects: false })
  })

  it('disables every control and preview effect when disabled', () => {
    const { container } = render(<AssistantAppearancePicker disabled />)
    for (const radio of screen.getAllByRole('radio')) {
      expect((radio as HTMLButtonElement).disabled).toBe(true)
      fireEvent.click(radio)
    }
    const toggle = screen.getByRole('switch', { name: 'Hiệu ứng' })
    expect((toggle as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(toggle)
    expect(assistantAppearance()).toEqual({ mascot: 'robot', effects: true })
    expect(container.querySelectorAll('[data-effects="false"]')).toHaveLength(4)
  })

  it('uses unique label associations when mounted more than once', () => {
    render(
      <>
        <AssistantAppearancePicker />
        <AssistantAppearancePicker />
      </>,
    )
    const radios = screen.getAllByRole('radio')
    expect(new Set(radios.map((radio) => radio.id)).size).toBe(8)
    expect(screen.getAllByRole('radio', { name: 'Cú' })).toHaveLength(2)
  })
})

describe('profile assistant settings', () => {
  function renderProfile(permitted: boolean) {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    const context = auth(permitted ? ['agency.read'] : [])
    return render(
      <MemoryRouter>
        <AuthContext.Provider value={context}>
          <ProfilePage />
        </AuthContext.Provider>
      </MemoryRouter>,
    )
  }

  it('appends appearance below visibility and retains it when the assistant is hidden', () => {
    renderProfile(true)
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Giao diện/ }))
    const visibility = screen.getByRole('switch', { name: /Hiện trợ lý ảo/ })
    const picker = screen.getByRole('radiogroup', { name: 'Linh vật' })
    expect(
      visibility.compareDocumentPosition(picker) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    fireEvent.click(visibility)
    expect(assistantPlacement().hidden).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Cáo' }))
    expect(assistantAppearance().mascot).toBe('fox')
    expect(assistantPlacement().hidden).toBe(true)
    expect(
      screen.getByRole('switch', { name: /Hiện gợi ý bước tiếp theo/ }),
    ).toBeTruthy()
    expect(screen.getByTestId('language-settings')).toBeTruthy()
  })

  it('keeps both assistant settings behind the existing read-permission guard', () => {
    renderProfile(false)
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Giao diện/ }))
    expect(screen.queryByRole('switch', { name: /Hiện trợ lý ảo/ })).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Linh vật' })).toBeNull()
    expect(screen.queryByRole('switch', { name: 'Hiệu ứng' })).toBeNull()
  })
})

describe('crafted mascot variants and moods', () => {
  const variants: MascotVariant[] = ['robot', 'cat', 'fox', 'owl']
  const moods: PetMood[] = [
    'idle',
    'wave',
    'happy',
    'think',
    'puzzled',
    'sad',
    'sleep',
  ]

  it.each(variants)(
    '%s has its own silhouette and all seven static mood expressions',
    (variant) => {
      const { container, rerender } = render(
        <PetMascot variant={variant} mood="idle" />,
      )
      for (const mood of moods) {
        rerender(<PetMascot variant={variant} mood={mood} effects={false} />)
        const pet = container.querySelector(`[data-variant="${variant}"]`)!
        expect(pet.getAttribute('aria-hidden')).toBe('true')
        expect(pet.getAttribute('data-mood')).toBe(mood)
        expect(pet.getAttribute('data-effects')).toBe('false')
        expect(pet.querySelectorAll(`[data-shape="${variant}"]`)).toHaveLength(
          1,
        )
        expect(
          pet.querySelector('[data-eyes]')?.getAttribute('data-eyes'),
        ).toBe(mood === 'wave' ? 'happy' : mood)
        expect(pet.querySelector('svg')?.getAttribute('viewBox')).toBe(
          '0 0 64 64',
        )
        expect(pet.querySelector('svg')?.getAttribute('focusable')).toBe(
          'false',
        )
        expect(
          pet.querySelector('animate, animateTransform, animateMotion'),
        ).toBeNull()
      }
    },
  )

  it('retains default robot API, responsive drawing and clamps fixed gaze values', () => {
    const { container } = render(
      <PetMascot mood="idle" size={48} look={{ x: 2, y: Number.NaN }} />,
    )
    const pet = container.querySelector<HTMLElement>('[data-variant="robot"]')!
    expect(pet.getAttribute('data-effects')).toBe('true')
    expect(pet.style.width).toBe('48px')
    expect(pet.style.height).toBe('48px')
    expect(pet.style.getPropertyValue('--pet-look-x')).toBe('1')
    expect(pet.style.getPropertyValue('--pet-look-y')).toBe('0')
    expect(container.querySelector('svg')?.getAttribute('width')).toBe('48')
  })

  it('uses no JS animation or blink timers even with effects enabled or reduced motion', () => {
    vi.useFakeTimers()
    const media = vi
      .spyOn(window, 'matchMedia')
      .mockReturnValue({ matches: true } as MediaQueryList)
    const { rerender } = render(<PetMascot mood="idle" />)
    for (const mood of moods) rerender(<PetMascot mood={mood} />)
    expect(vi.getTimerCount()).toBe(0)
    expect(media).not.toHaveBeenCalled()
  })

  it('retains readable expressions when effects are toggled off without scheduling timers', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(
      <PetMascot variant="cat" mood="think" />,
    )
    rerender(<PetMascot variant="cat" mood="think" effects={false} />)
    expect(
      container.querySelector('[data-effects="false"][data-mood="think"]'),
    ).toBeTruthy()
    expect(container.querySelector('[data-eyes="think"]')).toBeTruthy()
    expect(vi.getTimerCount()).toBe(0)
  })
})
