import gsap from 'gsap';

/** Starts animations and can stop them all at once, so a closed level leaves nothing running. */
export class Motion {
  reduced = false;
  private readonly live = new Set<gsap.core.Tween>();

  to(target: object, vars: gsap.TweenVars): gsap.core.Tween {
    const tween = gsap.to(target, {
      ...vars,
      onComplete: () => {
        this.live.delete(tween);
        (vars.onComplete as (() => void) | undefined)?.();
      },
    });
    this.live.add(tween);
    return tween;
  }

  stop(tween: gsap.core.Tween | undefined): void {
    if (!tween) return;
    tween.kill();
    this.live.delete(tween);
  }

  /** Stops every animation of one object. */
  stopFor(target: object): void {
    for (const t of this.live) if (t.targets().includes(target)) this.stop(t);
  }

  moving(target: object): boolean {
    return [...this.live].some((t) => t.targets().includes(target));
  }

  stopAll(): void {
    this.live.forEach((t) => t.kill());
    this.live.clear();
  }
}
