
export const loaderState = {
  current: 0,
  target: 0,
  raf: null,
  startTime: 0
};

export function setLoadingProgress(value) {
  loaderState.target = Math.max(0, Math.min(100, value));
  if (!loaderState.startTime) loaderState.startTime = performance.now();
  if (!loaderState.raf) {
    loaderState.raf = requestAnimationFrame(animateLoader);
  }
}

function animateLoader(timestamp) {
  const elapsed = timestamp - loaderState.startTime;
  const minDuration = 1200;

  let effectiveTarget = loaderState.target;
  if (effectiveTarget === 100 && elapsed < minDuration) {
    effectiveTarget = (elapsed / minDuration) * 100;
  }

  const diff = effectiveTarget - loaderState.current;
  if (diff > 0.1) {
    loaderState.current += diff * 0.15;
  } else {
    loaderState.current = effectiveTarget;
  }

  updateLoaderVisuals(loaderState.current);

  if (loaderState.current >= 99.9 && loaderState.target === 100 && elapsed >= minDuration) {
    loaderState.current = 100;
    updateLoaderVisuals(100);
    loaderState.raf = null;
    return;
  }

  loaderState.raf = requestAnimationFrame(animateLoader);
}

function updateLoaderVisuals(value) {
  const p = Math.max(0, Math.min(100, value));
  const fill = document.querySelector(".battle-loading-progress-fill");
  if (fill) fill.style.width = `${p}%`;

  const text = document.querySelector(".battle-loading-progress-text");
  if (text) {
    text.style.background = `linear-gradient(90deg, #10251d 0%, #10251d ${p}%, #e7d79e ${p}%, #e7d79e 100%)`;
    text.style.webkitBackgroundClip = "text";
    text.style.backgroundClip = "text";
    text.style.color = "transparent";
    text.style.textShadow = "none";
  }
}
