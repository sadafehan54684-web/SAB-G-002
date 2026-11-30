import { InputSnapshot } from './types';

export interface ExtendedInputSnapshot extends InputSnapshot {
  sprint: boolean;
  crouchToggled: boolean;
  jumpPressed: boolean;
  fireHeld: boolean;
  aimHeld: boolean;
  reloadPressed: boolean;
  toggleFireModePressed: boolean;
  interactPressed: boolean;
  healPressed: boolean;
}

/**
 * Unified zero-allocation input architecture for mobile touch (Android WebView/Chrome)
 * and desktop mouse/keyboard controls.
 *
 * Touch zones:
 * - Left virtual joystick pushes normalized moveX/moveY via setVirtualStick().
 * - Right screen drag on the canvas element rotates the third-person camera.
 * - Discrete action buttons (Fire, Aim, Reload, Sprint, Crouch, Jump) support
 *   multi-touch alongside camera drag and never accidentally rotate the camera.
 */
export class InputManager {
  private element: HTMLElement | null = null;
  private lookSensitivity = 1.0;

  private readonly pressedKeys = new Set<string>();
  private stickX = 0;
  private stickY = 0;

  private touchSprint = false;
  private crouchToggled = false;
  private jumpQueued = false;

  private leftTouchFireHeld = false;
  private rightTouchFireHeld = false;
  private mouseLeftHeld = false;
  private mouseRightHeld = false;
  private aimToggled = false;
  private reloadQueued = false;
  private fireModeToggleQueued = false;
  private interactQueued = false;
  private healQueued = false;

  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private zoomDelta = 0;

  private activeLookPointerId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;

  private readonly activeTouchPoints = new Map<number, { x: number; y: number }>();
  private lastPinchDistance = 0;

  private readonly crouchListeners = new Set<(crouching: boolean) => void>();
  private readonly sprintListeners = new Set<(sprinting: boolean) => void>();
  private readonly aimListeners = new Set<(aiming: boolean) => void>();

  private readonly snapshot: ExtendedInputSnapshot = {
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    zoomDelta: 0,
    activeTouches: 0,
    sprint: false,
    crouchToggled: false,
    jumpPressed: false,
    fireHeld: false,
    aimHeld: false,
    reloadPressed: false,
    toggleFireModePressed: false,
    interactPressed: false,
    healPressed: false,
  };

  public attach(element: HTMLElement): void {
    this.detach();
    this.element = element;

    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    element.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  public detach(): void {
    if (this.element) {
      this.element.removeEventListener('pointerdown', this.onPointerDown);
      this.element.removeEventListener('contextmenu', this.onContextMenu);
      this.element.removeEventListener('wheel', this.onWheel);
      this.element = null;
    }
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.resetAll();
  }

  public setLookSensitivity(value: number): void {
    this.lookSensitivity = Math.max(0.3, Math.min(2.5, value));
  }

  /** Called directly by the virtual joystick UI without triggering React state updates */
  public setVirtualStick(x: number, y: number): void {
    this.stickX = Math.max(-1, Math.min(1, x));
    this.stickY = Math.max(-1, Math.min(1, y));
  }

  public setTouchFire(held: boolean, side: 'left' | 'right' = 'right'): void {
    if (side === 'left') {
      this.leftTouchFireHeld = held;
    } else {
      this.rightTouchFireHeld = held;
    }
  }

  public toggleAim(): boolean {
    this.setAimState(!this.aimToggled);
    return this.aimToggled;
  }

  public setAimState(active: boolean): void {
    if (this.aimToggled !== active) {
      this.aimToggled = active;
      if (active && this.touchSprint) {
        this.touchSprint = false;
        this.sprintListeners.forEach((cb) => cb(false));
      }
      this.aimListeners.forEach((cb) => cb(this.aimToggled));
    }
  }

  public triggerReload(): void {
    this.reloadQueued = true;
  }

  public triggerFireModeToggle(): void {
    this.fireModeToggleQueued = true;
  }

  public triggerInteract(): void {
    this.interactQueued = true;
  }

  public triggerHeal(): void {
    this.healQueued = true;
  }

  /** Allows touch fire buttons to smoothly rotate the camera while holding & dragging */
  public addLookDelta(dx: number, dy: number): void {
    this.lookDeltaX += dx;
    this.lookDeltaY += dy;
  }

  public toggleTouchSprint(): boolean {
    this.setTouchSprint(!this.touchSprint);
    return this.touchSprint;
  }

  public setTouchSprint(active: boolean): void {
    if (this.touchSprint !== active) {
      this.touchSprint = active;
      if (active && this.crouchToggled) {
        this.setCrouchState(false);
      }
      if (active && this.aimToggled) {
        this.setAimState(false);
      }
      this.sprintListeners.forEach((cb) => cb(this.touchSprint));
    }
  }

  public toggleCrouch(): boolean {
    this.setCrouchState(!this.crouchToggled);
    return this.crouchToggled;
  }

  public setCrouchState(active: boolean): void {
    if (this.crouchToggled !== active) {
      this.crouchToggled = active;
      if (active && this.touchSprint) {
        this.touchSprint = false;
        this.sprintListeners.forEach((cb) => cb(false));
      }
      this.crouchListeners.forEach((cb) => cb(this.crouchToggled));
    }
  }

  public triggerJump(): void {
    this.jumpQueued = true;
  }

  public subscribeActionStates(
    onCrouch: (crouching: boolean) => void,
    onSprint: (sprinting: boolean) => void,
    onAim?: (aiming: boolean) => void
  ): () => void {
    this.crouchListeners.add(onCrouch);
    this.sprintListeners.add(onSprint);
    if (onAim) this.aimListeners.add(onAim);
    onCrouch(this.crouchToggled);
    onSprint(this.touchSprint);
    onAim?.(this.aimToggled);
    return () => {
      this.crouchListeners.delete(onCrouch);
      this.sprintListeners.delete(onSprint);
      if (onAim) this.aimListeners.delete(onAim);
    };
  }

  public resetAll(): void {
    this.pressedKeys.clear();
    this.stickX = 0;
    this.stickY = 0;
    this.touchSprint = false;
    this.crouchToggled = false;
    this.jumpQueued = false;
    this.leftTouchFireHeld = false;
    this.rightTouchFireHeld = false;
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
    this.aimToggled = false;
    this.reloadQueued = false;
    this.fireModeToggleQueued = false;
    this.interactQueued = false;
    this.healQueued = false;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.zoomDelta = 0;
    this.activeLookPointerId = null;
    this.activeTouchPoints.clear();
    this.lastPinchDistance = 0;
    this.crouchListeners.forEach((cb) => cb(false));
    this.sprintListeners.forEach((cb) => cb(false));
    this.aimListeners.forEach((cb) => cb(false));
  }

  /**
   * Copies current input state into a pre-allocated snapshot and consumes accumulated deltas.
   * Zero heap allocations per frame.
   */
  public consumeSnapshot(): ExtendedInputSnapshot {
    let keyX = 0;
    let keyY = 0;

    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) keyX -= 1;
    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) keyX += 1;
    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) keyY += 1;
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) keyY -= 1;

    let moveX = this.stickX + keyX;
    let moveY = this.stickY + keyY;
    const lenSq = moveX * moveX + moveY * moveY;
    if (lenSq > 1) {
      const invLen = 1 / Math.sqrt(lenSq);
      moveX *= invLen;
      moveY *= invLen;
    }

    const keySprint =
      this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');
    const keyFire = this.pressedKeys.has('KeyF');
    const aimActive = this.aimToggled || this.mouseRightHeld;
    // Allow left-click fire in both hipfire and ADS, alongside touch and keyboard fire
    const fireHeld =
      this.leftTouchFireHeld ||
      this.rightTouchFireHeld ||
      keyFire ||
      this.mouseLeftHeld;

    this.snapshot.moveX = moveX;
    this.snapshot.moveY = moveY;
    this.snapshot.lookDeltaX = this.lookDeltaX * this.lookSensitivity;
    this.snapshot.lookDeltaY = this.lookDeltaY * this.lookSensitivity;
    this.snapshot.zoomDelta = this.zoomDelta;
    this.snapshot.activeTouches = this.activeTouchPoints.size;
    this.snapshot.sprint = keySprint || this.touchSprint;
    this.snapshot.crouchToggled = this.crouchToggled;
    this.snapshot.jumpPressed = this.jumpQueued;
    this.snapshot.fireHeld = fireHeld;
    this.snapshot.aimHeld = aimActive;
    this.snapshot.reloadPressed = this.reloadQueued;
    this.snapshot.toggleFireModePressed = this.fireModeToggleQueued;
    this.snapshot.interactPressed = this.interactQueued;
    this.snapshot.healPressed = this.healQueued;

    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.zoomDelta = 0;
    this.jumpQueued = false;
    this.reloadQueued = false;
    this.fireModeToggleQueued = false;
    this.interactQueued = false;
    this.healQueued = false;

    return this.snapshot;
  }

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    // Only initiate camera look when touching the WebGL canvas directly
    if (e.target !== this.element) {
      return;
    }

    if (e.pointerType === 'mouse') {
      if (e.button === 0) {
        this.mouseLeftHeld = true;
        // Engage optional Pointer Lock on desktop canvas click for free mouse aiming
        if (document.pointerLockElement !== this.element && this.element?.requestPointerLock) {
          try {
            Promise.resolve(this.element.requestPointerLock()).catch(() => {});
          } catch {
            // Fallback to drag-aiming if pointer lock is restricted
          }
        }
      }
      if (e.button === 2) this.mouseRightHeld = true;
    }

    if (e.pointerType === 'touch') {
      this.activeTouchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activeTouchPoints.size === 2) {
        this.lastPinchDistance = this.computePinchDistance();
        this.activeLookPointerId = null;
        return;
      }
    }

    if (
      this.activeLookPointerId === null &&
      (e.pointerType !== 'mouse' || e.button === 0 || e.button === 2)
    ) {
      this.activeLookPointerId = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
    }
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (this.element && document.pointerLockElement === this.element) {
      this.lookDeltaX += e.movementX;
      this.lookDeltaY += e.movementY;
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.element && document.pointerLockElement === this.element && e.pointerType === 'mouse') {
      return;
    }

    if (e.pointerType === 'touch' && this.activeTouchPoints.has(e.pointerId)) {
      const pt = this.activeTouchPoints.get(e.pointerId);
      if (pt) {
        pt.x = e.clientX;
        pt.y = e.clientY;
      }

      if (this.activeTouchPoints.size === 2) {
        const dist = this.computePinchDistance();
        if (this.lastPinchDistance > 0) {
          this.zoomDelta += (this.lastPinchDistance - dist) * 0.03;
        }
        this.lastPinchDistance = dist;
        return;
      }
    }

    if (this.activeLookPointerId === e.pointerId) {
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.lookDeltaX += dx;
      this.lookDeltaY += dy;
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) this.mouseLeftHeld = false;
      if (e.button === 2) this.mouseRightHeld = false;
    }

    if (e.pointerType === 'touch') {
      this.activeTouchPoints.delete(e.pointerId);
      if (this.activeTouchPoints.size < 2) {
        this.lastPinchDistance = 0;
      }
    }

    if (this.activeLookPointerId === e.pointerId) {
      this.activeLookPointerId = null;
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.zoomDelta += e.deltaY * 0.008;
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyD' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'ShiftLeft' ||
      e.code === 'ShiftRight' ||
      e.code === 'KeyF'
    ) {
      this.pressedKeys.add(e.code);
      return;
    }

    if (!e.repeat) {
      if (e.code === 'Space') {
        e.preventDefault();
        this.triggerJump();
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        this.toggleCrouch();
      } else if (e.code === 'KeyR') {
        this.triggerReload();
      } else if (e.code === 'KeyV') {
        this.toggleAim();
      } else if (e.code === 'KeyB') {
        this.triggerFireModeToggle();
      } else if (e.code === 'KeyE') {
        this.triggerInteract();
      } else if (e.code === 'KeyH' || e.code === 'Digit4') {
        this.triggerHeal();
      }
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.pressedKeys.delete(e.code);
  };

  private readonly onWindowBlur = (): void => {
    this.pressedKeys.clear();
    this.leftTouchFireHeld = false;
    this.rightTouchFireHeld = false;
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
    this.activeLookPointerId = null;
    this.activeTouchPoints.clear();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.onWindowBlur();
    }
  };

  private computePinchDistance(): number {
    const iter = this.activeTouchPoints.values();
    const a = iter.next().value;
    const b = iter.next().value;
    if (!a || !b) return 0;
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }
}
