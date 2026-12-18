((renderGalaxy) => {
  const script = document.currentScript;
  const { mode } = script.dataset;
  const page = document.documentElement;
  const loadTimeout = 3000;
  const controller = new AbortController();
  const ready = new Promise((resolve) => {
    document.addEventListener("DOMContentLoaded", resolve, { once: true });
  });
  page.dataset.postGalaxy = "pending";
  const timeout = setTimeout(() => {
    controller.abort();
    delete page.dataset.postGalaxy;
  }, loadTimeout);

  fetch(new URL("../post-galaxy.json", script.src), { signal: controller.signal })
    .then((response) => {
      if (!response.ok) throw new Error(`Post galaxy: ${response.status}`);
      return response.json();
    })
    .then(async (posts) => {
      await ready;
      if (!controller.signal.aborted) renderGalaxy(groupPosts(posts, mode));
    })
    .catch(() => {
      // Keep the static list if the galaxy cannot load.
    })
    .finally(() => {
      clearTimeout(timeout);
      delete page.dataset.postGalaxy;
    });

  function groupPosts(posts, mode) {
    const byTag = mode === "tags";
    const groups = new Map();
    // Preserve the publishing index's newest-first order.
    for (const post of posts) {
      const names = byTag ? post.tags : [halfYearLabel(post.date)];
      for (const name of names) {
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name).push(post);
      }
    }
    const names = [...groups.keys()];
    if (byTag) names.sort();
    return names.map((name) => ({
      name,
      href: byTag ? `tag-${encodeURIComponent(name)}.html` : null,
      posts: groups.get(name),
    }));
  }

  function halfYearLabel(date) {
    const [year, month] = date.split("-");
    return `${year} ${Number(month) <= 6 ? "↑" : "↓"}`;
  }
})(function renderGalaxy(entries) {
  if (!entries.length) return;

  const circle = 2 * Math.PI;
  const scatterAngle = Math.PI / 8;
  const scatterExpansion = 0.18;
  const dustSize = 1.4;
  const revealDuration = 1.2;
  const orbitRevealDuration = 0.35;
  const starRevealStart = 0.22;
  const starRevealDuration = 0.5;

  const figure = document.createElement("figure");
  const plot = document.createElement("div");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return;

  figure.className = "post-galaxy";
  plot.className = "post-galaxy-plot";
  canvas.setAttribute("aria-hidden", "true");

  const preview = document.createElement("ul");
  preview.className = "post-galaxy-posts";
  preview.hidden = true;
  plot.append(canvas, preview);
  figure.append(plot);

  const postsPerTier = 3;
  const entriesByTier = new Map();
  for (const { name, href, posts } of entries) {
    const count = posts.length;
    const tier = Math.ceil(count / postsPerTier);
    const text = `${name} · ${count}`;
    const link = href ? newTabLink(href, text) : document.createElement("button");
    if (!href) {
      link.type = "button";
      link.textContent = text;
      link.setAttribute("aria-expanded", "false");
    }
    link.className = "post-galaxy-link";
    plot.append(link);

    const dust = Array.from(
      { length: 18 + Math.round(14 * Math.sqrt(count)) },
      () => ({
        angle: Math.random() * circle,
        distance: Math.sqrt(Math.random()),
        deflection: (Math.random() * 2 - 1) * scatterAngle,
        opacity: 0.2 + Math.random() * 0.5,
      }),
    );
    if (!entriesByTier.has(tier)) entriesByTier.set(tier, []);
    entriesByTier.get(tier).push({ link, href, dust, posts });
  }

  const tilt = 0.53;
  const orbitSpeed = circle / 170;
  const dragSpeed = 0.009;
  const dragThreshold = 5;
  const hoverResponse = 12;
  const tiers = [...entriesByTier].sort(([a], [b]) => b - a);
  const ringSteps = Math.max(1, tiers.length - 1);
  const radii = tiers.map((_, ring) => 0.22 + 0.78 * (ring / ringSteps));
  const stars = tiers.flatMap(([, members], ring) =>
    members.map((member, index) => {
      const weight = Math.sqrt(member.posts.length);
      return {
        ...member,
        radius: radii[ring],
        phase: circle * (index / members.length + ring * 0.382),
        spread: 12 + 4 * weight,
        size: 3 + 0.75 * weight,
        focus: 0,
        revealDelay: starRevealStart + index * 0.04,
      };
    }),
  );

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let width = 0;
  let height = 0;
  let rotation = -0.4;
  let visible = false;
  let frame = 0;
  let lastTime;
  let drag;
  let hovered;
  let selected;
  let previewBox;
  let spotlight = 0;
  let reveal = motion.matches ? 1 : 0;
  let suppressClick = false;

  function newTabLink(href, text) {
    const link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = text;
    return link;
  }

  function draw() {
    const centerX = width / 2;
    const centerY = height / 2;
    const outerRadius = width * 0.41;
    context.clearRect(0, 0, width, height);
    context.strokeStyle = "#586e75";
    context.lineWidth = 1.25;
    context.lineCap = "round";
    context.setLineDash([0, 7]);
    context.globalAlpha = 0.48 * ease(reveal / orbitRevealDuration);
    for (const radius of radii) {
      const orbit = outerRadius * radius;
      context.beginPath();
      context.ellipse(centerX, centerY, orbit, orbit * tilt, 0, 0, circle);
      context.stroke();
    }

    const focused = selected ?? hovered;
    context.fillStyle = "#073642";
    for (const star of stars) {
      const {
        link,
        dust,
        phase,
        radius,
        spread,
        size,
        focus,
        revealDelay,
      } = star;
      const starReveal = ease((reveal - revealDelay) / starRevealDuration);
      const angle = phase + rotation;
      const x = centerX + Math.cos(angle) * outerRadius * radius;
      const y = centerY + Math.sin(angle) * outerRadius * radius * tilt;
      star.x = x;
      star.y = y;
      const isFocused = star === focused;
      const brightness =
        (isFocused ? 1 : 1 - 0.75 * spotlight) * starReveal;
      for (const dot of dust) {
        const distance =
          6 + dot.distance * spread * (1 + scatterExpansion * focus);
        const direction = dot.angle + dot.deflection * focus;
        context.globalAlpha = dot.opacity * brightness;
        context.fillRect(
          x + Math.cos(direction) * distance,
          y + Math.sin(direction) * distance * 0.85,
          dustSize,
          dustSize,
        );
      }
      context.globalAlpha = 0.85 * brightness;
      context.beginPath();
      context.moveTo(x, y - size);
      context.lineTo(x + size, y);
      context.lineTo(x, y + size);
      context.lineTo(x - size, y);
      context.closePath();
      context.fill();
      link.style.left = `${x}px`;
      link.style.top = `${y}px`;
      link.style.opacity = brightness;
      link.style.zIndex = isFocused ? "1" : "";
    }
    if (previewBox) {
      const { left, top, width, height } = previewBox;
      context.clearRect(left - 3, top - 3, width + 6, height + 6);
    }
  }

  function positionPreview() {
    const margin = 8;
    const gap = 44;
    const labelGap = 4;
    const maxPreviewHeight = 280;
    const { x, y, link } = selected;
    const plotBox = plot.getBoundingClientRect();
    const labelBox = link.getBoundingClientRect();
    const centerX = width / 2;
    const below = Math.max(y + gap, labelBox.bottom - plotBox.top + labelGap);
    const above = y - gap;
    const leftEdge = Math.min(x - gap, labelBox.left - plotBox.left - labelGap);
    const rightEdge = Math.max(x + gap, labelBox.right - plotBox.left + labelGap);
    const innerWidth = width - 2 * margin;
    const innerHeight = height - 2 * margin;
    const scrollTop = preview.scrollTop;
    preview.style.maxHeight = `${innerHeight}px`;
    const fullPanel = preview.getBoundingClientRect();
    const fitsAtFullHeight = preview.scrollHeight <= preview.clientHeight;

    const directions = {
      left: { width: leftEdge - margin, height: innerHeight },
      right: { width: width - rightEdge - margin, height: innerHeight },
      up: { width: innerWidth, height: above - margin },
      down: { width: innerWidth, height: height - below - margin },
    };
    const horizontal = x > centerX ? ["left", "right"] : ["right", "left"];
    const vertical = y > height / 2 ? ["up", "down"] : ["down", "up"];
    const preferred =
      Math.abs(x - centerX) > width * 0.13
        ? [...horizontal, ...vertical]
        : [...vertical, ...horizontal];
    // Keep the measured width to avoid rewrapping titles.
    const candidates = preferred.filter(
      (side) => directions[side].width >= fullPanel.width,
    );
    const fit = fitsAtFullHeight
      ? candidates.find((side) => directions[side].height >= fullPanel.height)
      : undefined;
    const direction =
      fit ??
      candidates.reduce((best, side) =>
        directions[side].height > directions[best].height ? side : best,
      );
    const panelLimit = Math.min(maxPreviewHeight, directions[direction].height);
    preview.style.maxHeight = `${panelLimit}px`;
    const { width: panelWidth, height: panelHeight } = preview.getBoundingClientRect();
    preview.scrollTop = scrollTop;

    let left = x - panelWidth / 2;
    let top = y - panelHeight / 2;
    switch (direction) {
      case "left":
        left = leftEdge - panelWidth;
        break;
      case "right":
        left = rightEdge;
        break;
      case "up":
        top = above - panelHeight;
        break;
      case "down":
        top = below;
        break;
    }
    left = Math.max(margin, Math.min(left, width - panelWidth - margin));
    top = Math.max(margin, Math.min(top, height - panelHeight - margin));
    preview.style.left = `${left}px`;
    preview.style.top = `${top}px`;
    previewBox = { left, top, width: panelWidth, height: panelHeight };
    updateLabelVisibility(preview.getBoundingClientRect());
  }

  function updateLabelVisibility(panel) {
    for (const star of stars) {
      const { link } = star;
      const label = link.getBoundingClientRect();
      const covered =
        star !== selected &&
        label.right > panel.left &&
        label.left < panel.right &&
        label.bottom > panel.top &&
        label.top < panel.bottom;
      link.style.visibility = covered ? "hidden" : "";
    }
  }

  function showPreview(star) {
    selected = star;
    preview.hidden = !star;
    previewBox = undefined;
    for (const candidate of stars) {
      const { link, href } = candidate;
      const disabled = star && candidate !== star;
      if (disabled) link.setAttribute("aria-disabled", "true");
      else link.removeAttribute("aria-disabled");
      if (!href) {
        link.setAttribute("aria-expanded", String(candidate === star));
      } else if (disabled) {
        link.removeAttribute("href");
      } else {
        link.href = href;
      }
      if (!star) link.style.visibility = "";
    }
    if (star) {
      const items = star.posts.map(({ href, title }) => {
        const item = document.createElement("li");
        item.append(newTabLink(href, title));
        return item;
      });
      preview.replaceChildren(...items);
      preview.scrollTop = 0;
      positionPreview();
    }
    redraw();
  }

  function starAt(event) {
    const bounds = plot.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    let nearest;
    let closest = Infinity;
    for (const star of stars) {
      const distance = Math.hypot(star.x - x, star.y - y);
      if (distance < star.spread + 6 && distance < closest) {
        closest = distance;
        nearest = star;
      }
    }
    return nearest;
  }

  function tick(time) {
    const elapsed = Math.min((time - (lastTime ?? time)) / 1000, 0.05);
    lastTime = time;
    reveal = Math.min(1, reveal + elapsed / revealDuration);
    const focused = selected ?? hovered;
    if (!drag && !focused && !plot.querySelector(":focus-visible")) {
      rotation = (rotation + elapsed * orbitSpeed) % circle;
    }
    const blend = 1 - Math.exp(-elapsed * hoverResponse);
    spotlight += (Number(Boolean(focused)) - spotlight) * blend;
    for (const star of stars) {
      star.focus += (Number(star === focused) - star.focus) * blend;
    }
    draw();
    frame = requestAnimationFrame(tick);
  }

  function ease(value) {
    const progress = Math.max(0, Math.min(1, value));
    return progress * progress * (3 - 2 * progress);
  }

  function setHover(star) {
    if (hovered === star) return;
    hovered = star;
    if (motion.matches) redraw();
  }

  function redraw() {
    if (motion.matches) {
      reveal = 1;
      spotlight = Number(Boolean(selected ?? hovered));
      for (const star of stars) star.focus = 0;
    }
    if (width) draw();
  }

  function syncRotation() {
    if (visible && width && !motion.matches) {
      if (!frame) frame = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = undefined;
    }
  }

  new ResizeObserver(() => {
    width = plot.clientWidth;
    height = plot.clientHeight;
    if (width && height) {
      const scale = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(
        canvas.width / width,
        0,
        0,
        canvas.height / height,
        0,
        0,
      );
      previewBox = undefined;
      draw();
      if (selected) {
        positionPreview();
        draw();
      }
    }
    syncRotation();
  }).observe(plot);

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncRotation();
  }).observe(plot);
  motion.addEventListener("change", () => {
    if (motion.matches) redraw();
    syncRotation();
  });

  plot.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag) return;
    suppressClick = false;
    if (preview.contains(event.target)) return;
    drag = { id: event.pointerId, startX: event.clientX, rotation };
    event.target.setPointerCapture(event.pointerId);
  });
  plot.addEventListener("pointermove", (event) => {
    if (!drag && event.pointerType === "mouse") {
      if (preview.contains(event.target)) {
        setHover(undefined);
      } else {
        const link = event.target.closest(".post-galaxy-link");
        setHover(link ? stars.find((star) => star.link === link) : starAt(event));
      }
      return;
    }
    if (event.pointerId !== drag?.id) return;
    const distance = event.clientX - drag.startX;
    if (!suppressClick && Math.abs(distance) < dragThreshold) return;
    suppressClick = true;
    setHover(undefined);
    rotation = (drag.rotation + distance * dragSpeed) % circle;
    if (selected) showPreview(undefined);
    else draw();
  });
  plot.addEventListener("pointerleave", () => setHover(undefined));
  plot.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId === drag?.id) drag = undefined;
  });
  plot.addEventListener("dragstart", (event) => event.preventDefault());
  plot.addEventListener("click", (event) => {
    if (suppressClick && event.detail) {
      event.preventDefault();
      suppressClick = false;
      return;
    }
    if (preview.contains(event.target) || event.target.closest("a")) return;
    const button = event.target.closest("button");
    if (button?.hasAttribute("aria-disabled") || (!button && !event.detail)) return;
    const star = button ? stars.find(({ link }) => link === button) : starAt(event);
    showPreview(star === selected ? undefined : star);
  });

  document.querySelector("#content > .title").after(figure);
});
