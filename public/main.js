/**
 * Twin Shots Graphics — Core Frontend Coordination Engine
 */

// Services and prices as set in the admin panel, loaded from /api/services
let servicesList = [];

let bookingData = {
  service: null,
  durationLabel: null,
  price: '',
  clientName: null,
  clientEmail: null,
  clientPhone: null,
  customNotes: null
};

let lastFocusedBeforeOverlay = null;

// Escapes text from the database before it goes into HTML.
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

// Asks Cloudinary for a smaller, compressed copy of a photo. Other URLs are left alone.
function sizedPhoto(url, width) {
  return String(url ?? '').replace(
    /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/,
    `$1c_limit,w_${width},f_auto,q_auto/`
  );
}

// Makes a URL safe to use inside CSS url('...').
function cssUrl(url) {
  return String(url ?? '').replace(/["'()\\\s]/g, encodeURIComponent);
}

// Initialize Homepage Data Pipes on Load
document.addEventListener('DOMContentLoaded', () => {
  loadSettings().then(settings => {
    initializeDynamicHero(settings);
    initializeFounderPhotos(settings);
  });
  initializeDynamicGallery();
  initializeServices();
  initializeNavigation();
  initializeGalleryArrows();
  initializeRevealOnScroll();
  initializeOverlayBehaviour();
});

/**
 * 1. DYNAMIC CONTENT LOADERS (Pulls Live Admin Uploads)
 */
async function loadSettings() {
  try {
    const res = await fetch('/api/settings');
    if (!res.ok) return {};
    return await res.json();
  } catch (err) {
    console.error('Failed to load site settings:', err);
    return {};
  }
}

function initializeDynamicHero(settings) {
  const leftFrame = document.querySelector('.hero-half.left .hero-frame');
  const rightFrame = document.querySelector('.hero-half.right .hero-frame');

  if (settings.hero_left && leftFrame) {
    leftFrame.style.backgroundImage = `url('${cssUrl(sizedPhoto(settings.hero_left, 1600))}')`;
  }
  if (settings.hero_right && rightFrame) {
    rightFrame.style.backgroundImage = `url('${cssUrl(sizedPhoto(settings.hero_right, 1600))}')`;
  }
}

async function initializeDynamicGallery() {
  try {
    const res = await fetch('/api/gallery');
    if (!res.ok) return;
    const items = await res.json();

    const track = document.querySelector('.gallery-track');
    if (!track) return;

    // Only clear placeholders if there are active admin uploads loaded from the cloud
    if (items && items.length > 0) {
      track.innerHTML = items.map(item => {
        const alt = [item.title, item.description].filter(Boolean).join(' — ') ||
          'Recent photography work by Twin Shots Graphics, Mongu';
        return `
          <figure class="gallery-item">
            <img src="${escapeHtml(sizedPhoto(item.image_url, 1000))}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async">
            ${item.title ? `<figcaption>${escapeHtml(item.title)}</figcaption>` : ''}
          </figure>`;
      }).join('');
    }
  } catch (err) {
    console.error('Failed to populate recent frames gallery engine:', err);
  }
}

async function initializeServices() {
  const grid = document.getElementById('servicesGrid');
  if (!grid) return;
  try {
    const res = await fetch('/api/services');
    if (!res.ok) throw new Error('Services request failed');
    const services = (await res.json()).map(svc => ({
      ...svc,
      title: (svc.title || '').trim(),
      subtitle: (svc.subtitle || '').trim(),
      price_label: (svc.price_label || '').trim()
    }));
    servicesList = services;
    renderBookingServices();

    grid.innerHTML = services.map((svc, i) => `
      <div class="service-card" role="button" tabindex="0" data-service="${escapeHtml(svc.title)}"
           aria-label="Book ${escapeHtml(svc.title)}${svc.price_label ? ', ' + escapeHtml(svc.price_label) : ''}">
        <div class="service-card-image${svc.image_url ? ' has-image' : ''}" style="${svc.image_url ? `background-image:url('${escapeHtml(cssUrl(sizedPhoto(svc.image_url, 800)))}')` : ''}">
          <span class="num">${String(i + 1).padStart(2, '0')}</span>
        </div>
        <div class="service-card-body">
          <h3>${escapeHtml(svc.title)}${svc.subtitle ? `<br><span>${escapeHtml(svc.subtitle)}</span>` : ''}</h3>
          ${svc.price_label ? `<div class="price-tag">${escapeHtml(svc.price_label)}</div>` : ''}
        </div>
      </div>
    `).join('');

    grid.addEventListener('click', (e) => {
      const card = e.target.closest('.service-card[data-service]');
      if (card) selectService(card.dataset.service);
    });
  } catch (err) {
    console.error('Failed to load services:', err);
    grid.innerHTML = '';
    renderBookingServices();
  }
}

// Step 1 of the booking panel: the same services and prices as the homepage cards
function renderBookingServices() {
  const container = document.getElementById('bookingServices');
  if (!container) return;
  if (!servicesList.length) {
    container.innerHTML = '<p class="booking-note">We couldn\'t load our services right now. Please call us on <a class="gold" href="tel:+260977750399">+260 977 750 399</a>.</p>';
    return;
  }
  container.innerHTML = servicesList.map((svc, i) => `
    <div class="tile-card" role="button" tabindex="0" data-service="${escapeHtml(svc.title)}">
      <div class="tile-meta"><span>${String(i + 1).padStart(2, '0')}</span><div class="indicator"></div></div>
      <h4>${escapeHtml(svc.title)} <span class="tile-price">${escapeHtml(svc.price_label || 'Quote')}</span></h4>
      ${svc.subtitle ? `<p>${escapeHtml(svc.subtitle)}</p>` : ''}
    </div>
  `).join('');
}

function initializeFounderPhotos(settings) {
  document.querySelectorAll('.founder-photo-frame[data-img-key]').forEach(frame => {
    const key = frame.dataset.imgKey;
    if (settings[key]) {
      frame.style.backgroundImage = `url('${cssUrl(sizedPhoto(settings[key], 400))}')`;
    }
  });

  const textMap = {
    founder1Name: 'founder_1_name', founder1Role: 'founder_1_role', founder1Bio: 'founder_1_bio',
    founder2Name: 'founder_2_name', founder2Role: 'founder_2_role', founder2Bio: 'founder_2_bio'
  };
  Object.entries(textMap).forEach(([elId, settingKey]) => {
    const el = document.getElementById(elId);
    if (el && settings[settingKey]) el.textContent = settings[settingKey];
  });

  // Keep the photo descriptions in step with the names the admin has set.
  ['1', '2'].forEach(n => {
    const name = settings[`founder_${n}_name`];
    const frame = document.querySelector(`.founder-photo-frame[data-img-key="founder_${n}_photo"]`);
    if (name && frame) frame.setAttribute('aria-label', `Portrait of ${name}`);
  });
}

/**
 * 2. PAGE INTERACTIONS (navigation, gallery arrows, scroll reveals)
 */
function initializeNavigation() {
  const nav = document.getElementById('siteNav');
  const toggle = document.getElementById('navToggle');
  const links = document.getElementById('navLinks');

  const onScroll = () => nav && nav.classList.toggle('scrolled', window.scrollY > 40);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (!toggle || !links) return;
  const setOpen = (open) => {
    nav.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  toggle.addEventListener('click', () => setOpen(!nav.classList.contains('menu-open')));
  links.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setOpen(false)));
}

function initializeGalleryArrows() {
  const container = document.getElementById('galleryContainer');
  if (!container) return;
  document.querySelectorAll('.gallery-arrow').forEach(btn => {
    btn.addEventListener('click', () => {
      const dir = Number(btn.dataset.dir) || 1;
      container.scrollBy({ left: dir * container.clientWidth * 0.8, behavior: 'smooth' });
    });
  });
}

function initializeRevealOnScroll() {
  const sections = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) {
    sections.forEach(s => s.classList.add('visible'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  sections.forEach(s => observer.observe(s));
}

function initializeOverlayBehaviour() {
  const overlay = document.getElementById('bookingOverlay');

  // Booking panel choices (step 1: service, step 2: standard or custom)
  document.getElementById('bookingServices')?.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-service]');
    if (tile) selectService(tile.dataset.service);
  });
  document.getElementById('durationContainer')?.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-layout]');
    if (tile) selectLayout(tile.dataset.layout, tile.dataset.price);
  });

  // Click on the dimmed backdrop closes the panel
  if (overlay) {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) toggleBookingOverlay(false);
    });
  }

  document.addEventListener('keydown', (e) => {
    // Escape closes the booking panel or the mobile menu
    if (e.key === 'Escape') {
      if (overlay && overlay.classList.contains('open')) toggleBookingOverlay(false);
      const nav = document.getElementById('siteNav');
      if (nav && nav.classList.contains('menu-open')) document.getElementById('navToggle').click();
    }
    // Enter / Space activates card "buttons" for keyboard users
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"]')) {
      e.preventDefault();
      e.target.click();
    }
  });
}

/**
 * 3. INTERACTIVE BOOKING ENGINE STEP CONTROLLER
 */
function toggleBookingOverlay(forceOpen) {
  const overlay = document.getElementById('bookingOverlay');
  if (!overlay) return;
  const open = typeof forceOpen === 'boolean' ? forceOpen : !overlay.classList.contains('open');
  const wasOpen = overlay.classList.contains('open');

  overlay.classList.toggle('open', open);
  overlay.setAttribute('aria-hidden', String(!open));
  document.body.classList.toggle('no-scroll', open);

  if (open && !wasOpen) {
    lastFocusedBeforeOverlay = document.activeElement;
    if (!bookingData.service) showStep(1);
    const closeBtn = overlay.querySelector('.close-btn');
    if (closeBtn) setTimeout(() => closeBtn.focus(), 50);
  } else if (!open && wasOpen) {
    // After a finished booking, reset so the next visit starts fresh
    if (document.getElementById('step4').classList.contains('active')) {
      clearBookingState();
      showStep(1);
    }
    if (lastFocusedBeforeOverlay && lastFocusedBeforeOverlay.focus) lastFocusedBeforeOverlay.focus();
  }
}

function showStep(stepNum) {
  document.querySelectorAll('.booking-step').forEach(step => step.classList.remove('active'));
  const currentStep = document.getElementById(`step${stepNum}`);
  if (currentStep) currentStep.classList.add('active');

  const fill = document.getElementById('progressFill');
  if (fill) fill.style.width = `${(Math.min(stepNum, 3) / 3) * 100}%`;

  const panel = document.querySelector('.booking-panel');
  if (panel) panel.scrollTop = 0;
}

function prevStep(stepNum) {
  showStep(stepNum);
}

function selectService(serviceName) {
  bookingData.service = serviceName;

  const overlay = document.getElementById('bookingOverlay');
  if (overlay && !overlay.classList.contains('open')) {
    toggleBookingOverlay(true); // Opens the panel if it isn't already open; never closes it
  }

  const titleEl = document.getElementById('step2Title');
  const container = document.getElementById('durationContainer');
  if (!container || !titleEl) return;

  const svc = servicesList.find(item => item.title === serviceName);
  const price = svc ? svc.price_label : '';

  titleEl.innerHTML = price ? 'Choose your <em>Option</em>' : 'Request a <em>Custom Quote</em>';
  container.innerHTML = `
    ${price ? `
      <div class="tile-card" role="button" tabindex="0" data-layout="Standard Booking" data-price="${escapeHtml(price)}">
        <div class="tile-meta"><span>A</span><div class="indicator"></div></div>
        <h4>Standard Booking <span class="tile-price">${escapeHtml(price)}</span></h4>
        <p>Our listed rate. We'll confirm the details and final price with you.</p>
      </div>` : ''}
    <div class="tile-card" role="button" tabindex="0" data-layout="Custom Quote Request" data-price="">
      <div class="tile-meta"><span>${price ? 'B' : 'A'}</span><div class="indicator"></div></div>
      <h4>Custom Request <span class="tile-price">Quote</span></h4>
      <p>Need extra hours, travel, a fast turnaround or something different? Tell us and we'll send you a quote.</p>
    </div>
  `;

  showStep(2);
}

// An empty price means the client wants a custom quote
function selectLayout(label, price) {
  bookingData.durationLabel = label;
  bookingData.price = price;

  const notesField = document.getElementById('customNotesField');
  if (notesField) notesField.style.display = price ? 'none' : 'block';
  if (price) document.getElementById('clientNotes').value = '';

  document.getElementById('bookingSummaryReceipt').innerHTML = `
    <div class="receipt-row"><span>Service Type:</span><b>${escapeHtml(bookingData.service)}</b></div>
    <div class="receipt-row"><span>Selected Option:</span><b>${escapeHtml(label)}</b></div>
    <div class="receipt-row total"><span>Listed Price:</span><strong>${escapeHtml(price || 'We will send a quote')}</strong></div>
  `;

  setFormError('');
  showStep(3);
}

function setFormError(message, fieldId) {
  const errorEl = document.getElementById('formError');
  if (errorEl) errorEl.textContent = message;
  document.querySelectorAll('.form-group input').forEach(i => i.removeAttribute('aria-invalid'));
  if (fieldId) {
    const field = document.getElementById(fieldId);
    if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
  }
}

function showConfirmation(title, paragraphs) {
  document.getElementById('confirmTitle').innerHTML = title;
  document.getElementById('confirmText').innerHTML = paragraphs.map(p => `<p>${p}</p>`).join('');
  showStep(4);
}

/**
 * 4. LIVE DATABASE TRANSMISSION VAULT
 */
async function submitFinalBooking() {
  bookingData.clientName = document.getElementById('clientName').value.trim();
  bookingData.clientEmail = document.getElementById('clientEmail').value.trim();
  bookingData.clientPhone = document.getElementById('clientPhone').value.trim();

  const notesEl = document.getElementById('clientNotes');
  bookingData.customNotes = notesEl ? notesEl.value.trim() : '';

  if (!bookingData.clientName) {
    setFormError('Please tell us your name so we can log your request.', 'clientName');
    return;
  }
  if (!bookingData.clientPhone || bookingData.clientPhone.replace(/\D/g, '').length < 9) {
    setFormError('Please enter a valid phone number so we can reach you.', 'clientPhone');
    return;
  }
  if (bookingData.clientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bookingData.clientEmail)) {
    setFormError('That email address doesn\'t look right. Fix it or leave it empty.', 'clientEmail');
    return;
  }
  setFormError('');

  const payload = {
    client_name: bookingData.clientName,
    client_phone: bookingData.clientPhone,
    client_email: bookingData.clientEmail,
    service_id: bookingData.service,
    layout_label: bookingData.durationLabel,
    calculated_cost: bookingData.price || 'Quote Pending',
    custom_notes: bookingData.customNotes
  };

  const submitBtn = document.getElementById('submitBookingBtn');
  if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Sending…'; }

  const name = escapeHtml(bookingData.clientName);
  const service = escapeHtml(bookingData.service);
  const phone = escapeHtml(bookingData.clientPhone);

  try {
    const response = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error('Database server rejected submission parameters.');
    }

    await response.json();

    const lines = [`Thank you, <b>${name}</b>. Your request for <b>${service}</b> has been logged in our system.`];
    if (bookingData.price) {
      lines.push(`Listed price: <b class="gold">${escapeHtml(bookingData.price)}</b>`);
    } else {
      lines.push('Our studio team will review your notes and prepare an accurate custom quote.');
    }
    lines.push(`We will check our booking calendar and contact you at <b>${phone}</b> shortly.`);
    showConfirmation('Request <em>received</em>', lines);

  } catch (err) {
    console.error('API Error during pipeline delivery:', err);

    // Fallback Cache Insurance System (Saves client session parameters locally if connection drops)
    try {
      const existingLogs = JSON.parse(localStorage.getItem('twinlens_inquiries')) || [];
      existingLogs.push({ ...bookingData, timestamp: new Date().toISOString() });
      localStorage.setItem('twinlens_inquiries', JSON.stringify(existingLogs));
    } catch (storageErr) {
      console.error('Could not cache inquiry locally:', storageErr);
    }

    showConfirmation('Almost <em>there</em>', [
      'We ran into a network problem sending your request, so we saved a copy on this device.',
      'To be sure we get it, please call Clive on <a class="gold" href="tel:+260977750399">+260 977 750 399</a> or Lucky on <a class="gold" href="tel:+260779880167">+260 779 880 167</a>.'
    ]);
  } finally {
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Confirm Booking Inquiry'; }
  }
}

function clearBookingState() {
  bookingData = { service: null, durationLabel: null, price: '', clientName: null, clientEmail: null, clientPhone: null, customNotes: null };
  document.getElementById('clientName').value = '';
  document.getElementById('clientEmail').value = '';
  document.getElementById('clientPhone').value = '';
  const notesEl = document.getElementById('clientNotes');
  if (notesEl) notesEl.value = '';
  setFormError('');
}

// Global hook exposures for embedded HTML inline clicks
window.toggleBookingOverlay = toggleBookingOverlay;
window.prevStep = prevStep;
window.submitFinalBooking = submitFinalBooking;
