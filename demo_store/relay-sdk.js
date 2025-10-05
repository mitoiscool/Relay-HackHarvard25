/**
 * Relay SDK - Payment verification system
 * Version: 1.0.0
 * 
 * Integration:
 * <script src="https://your-domain.com/static/relay-sdk.js" data-relay-key="your_api_key"></script>
 */

(function () {
    'use strict';

    class RelaySDK {
        constructor(apiKey) {
            this.apiKey = apiKey;
            this.apiEndpoint = 'http://127.0.0.1:5000/api/relay';
            this.sessionId = this.generateSessionId();
            this.behaviorData = {
                mouseMovements: 0,
                keystrokes: 0,
                formInteractions: 0,
                timeOnPage: Date.now(),
                copyPasteEvents: 0
            };

            this.init();
        }

        init() {
            console.log('[Relay SDK] Initializing...');

            // Wait for DOM to be ready
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', () => this.setup());
            } else {
                this.setup();
            }
        }

        setup() {
            // Detect and enhance checkout forms
            this.detectCheckoutForms();

            // Add handler for checkout-submit button specifically
            this.attachCheckoutSubmitHandler();

            // Start tracking user behavior
            this.trackBehavior();

            // Collect device fingerprint
            this.collectDeviceFingerprint();

            // Check WebAuthn support
            this.webAuthnAvailable = this.checkWebAuthnSupport();

            console.log('[Relay SDK] Ready');
            console.log('[Relay SDK] WebAuthn available:', this.webAuthnAvailable);
        }

        checkWebAuthnSupport() {
            // Check if browser supports WebAuthn
            return !!(navigator.credentials &&
                navigator.credentials.create &&
                navigator.credentials.get &&
                window.PublicKeyCredential);
        }

        attachCheckoutSubmitHandler() {
            // Look for button with ID "checkout-submit"
            const checkoutButton = document.getElementById('checkout-submit');

            if (!checkoutButton) {
                return; // No specific checkout button found
            }

            console.log('[Relay SDK] Found checkout-submit button');

            // Prevent double-attachment
            if (checkoutButton.hasAttribute('data-relay-attached')) {
                return;
            }
            checkoutButton.setAttribute('data-relay-attached', 'true');

            // Add click handler with high priority (capture phase)
            checkoutButton.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();

                console.log('[Relay SDK] Checkout button clicked - verifying...');

                // Find the parent form
                const form = checkoutButton.closest('form');

                if (form) {
                    await this.handleFormSubmit(e, form, checkoutButton);
                } else {
                    // No form found, collect data from page
                    await this.handleButtonClick(e, checkoutButton);
                }
            }, { capture: true }); // Use capture phase to intercept early

            // Also intercept form submission if in a form
            const parentForm = checkoutButton.closest('form');
            if (parentForm && !parentForm.hasAttribute('data-relay-enhanced')) {
                this.enhanceForm(parentForm);
            }
        }

        detectCheckoutForms() {
            // Common selectors for checkout forms
            const selectors = [
                'form[action*="checkout"]',
                'form[action*="payment"]',
                'form[id*="checkout"]',
                'form[id*="payment"]',
                'form[class*="checkout"]',
                'form[class*="payment"]',
                'form:has(input[name*="card"])',
                'form:has(input[type="email"]):has(button[type="submit"])'
            ];

            let forms = [];

            // Try each selector
            for (const selector of selectors) {
                try {
                    const found = document.querySelectorAll(selector);
                    forms.push(...found);
                } catch (e) {
                    // Ignore invalid selectors
                }
            }

            // Remove duplicates
            forms = [...new Set(forms)];

            if (forms.length === 0) {
                console.warn('[Relay SDK] No checkout forms detected. Use Relay.attach() to manually attach to a form.');
                return;
            }

            console.log(`[Relay SDK] Detected ${forms.length} checkout form(s)`);

            // Enhance each form
            forms.forEach(form => this.enhanceForm(form));
        }

        enhanceForm(form) {
            // Prevent double-enhancement
            if (form.hasAttribute('data-relay-enhanced')) {
                return;
            }
            form.setAttribute('data-relay-enhanced', 'true');

            // Find submit button
            const submitButton = form.querySelector('button[type="submit"]') ||
                form.querySelector('input[type="submit"]') ||
                form.querySelector('button:not([type])');

            if (!submitButton) {
                console.warn('[Relay SDK] No submit button found in form');
                return;
            }

            // Add Relay badge
            this.addRelayBadge(submitButton);

            // Track form interactions
            this.trackFormInteractions(form);

            // Intercept form submission
            form.addEventListener('submit', (e) => this.handleFormSubmit(e, form));

            console.log('[Relay SDK] Form enhanced');
        }

        addRelayBadge(submitButton) {
            // Create badge container
            const badge = document.createElement('div');
            badge.className = 'relay-badge';
            badge.innerHTML = `
                <div style="
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;
                    margin-top: 12px;
                    padding: 8px 12px;
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                    font-size: 13px;
                    color: #6b7280;
                    background: linear-gradient(135deg, #f3f4f6 0%, #e5e7eb 100%);
                    border-radius: 8px;
                    border: 1px solid #d1d5db;
                    box-shadow: 0 1px 2px rgba(0,0,0,0.05);
                    transition: all 0.2s ease;
                ">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke="#1434CB" fill="#1434CB" opacity="0.2"/>
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke="#1434CB"/>
                    </svg>
                    <span style="font-weight: 500;">Payments protected by <span style="color: #1434CB; font-weight: 600;">Relay</span></span>
                </div>
            `;

            // Insert after submit button
            if (submitButton.parentNode) {
                submitButton.parentNode.insertBefore(badge, submitButton.nextSibling);
            }

            // Add hover effect
            badge.addEventListener('mouseenter', () => {
                badge.firstElementChild.style.transform = 'scale(1.02)';
                badge.firstElementChild.style.boxShadow = '0 4px 6px rgba(0,0,0,0.1)';
            });
            badge.addEventListener('mouseleave', () => {
                badge.firstElementChild.style.transform = 'scale(1)';
                badge.firstElementChild.style.boxShadow = '0 1px 2px rgba(0,0,0,0.05)';
            });
        }

        trackBehavior() {
            // Track mouse movements
            document.addEventListener('mousemove', () => {
                this.behaviorData.mouseMovements++;
            });

            // Track keystrokes
            document.addEventListener('keydown', () => {
                this.behaviorData.keystrokes++;
            });

            // Track copy/paste
            document.addEventListener('paste', () => {
                this.behaviorData.copyPasteEvents++;
            });
        }

        trackFormInteractions(form) {
            const inputs = form.querySelectorAll('input, select, textarea');

            inputs.forEach(input => {
                input.addEventListener('focus', () => {
                    this.behaviorData.formInteractions++;
                });
            });
        }

        async handleFormSubmit(event, form, clickedButton = null) {
            event.preventDefault();
            event.stopPropagation();

            console.log('[Relay SDK] Form submission intercepted');

            // Check for validation errors before proceeding
            const validationErrors = document.querySelectorAll('.validation-error');
            const fieldErrors = document.querySelectorAll('.field-error');

            if (validationErrors.length > 0 || fieldErrors.length > 0) {
                console.log('[Relay SDK] Form has validation errors, skipping Relay processing');
                return;
            }

            // Show loading state
            const submitButton = clickedButton || form.querySelector('button[type="submit"]') || document.getElementById('checkout-submit');
            const originalText = submitButton?.textContent;
            const originalDisabled = submitButton?.disabled;

            if (submitButton) {
                submitButton.disabled = true;
                submitButton.textContent = 'Verifying...';
            }

            try {
                // Collect form data
                const formData = await this.collectFormData(form);

                // Validate cart is not empty and has valid amount
                const cart = JSON.parse(localStorage.getItem('cart')) || [];
                if (cart.length === 0) {
                    console.log('[Relay SDK] Cart is empty - blocking transaction');
                    alert('Your cart is empty. Please add items before checking out.');

                    // Restore button
                    if (submitButton) {
                        submitButton.disabled = originalDisabled;
                        submitButton.textContent = originalText;
                    }
                    return;
                }

                // Validate amount is greater than 0
                if (formData.amount <= 0) {
                    console.log('[Relay SDK] Invalid amount - blocking transaction');
                    alert('Invalid order amount. Please check your cart and try again.');

                    // Restore button
                    if (submitButton) {
                        submitButton.disabled = originalDisabled;
                        submitButton.textContent = originalText;
                    }
                    return;
                }

                // Submit to Relay
                const result = await this.submitCheckout(formData);

                console.log('[Relay SDK] Action:', result.action);

                // Handle different actions from rules
                if (result.action === 'deny' || !result.success) {
                    // Show rules information if available
                    let message = 'Transaction blocked by verification rules.';
                    if (result.rules_applied && result.rules_applied.length > 0) {
                        const ruleNames = result.rules_applied
                            .map(rule => rule.name || 'Unnamed Rule')
                            .filter(name => name.trim() !== '')
                            .join(', ');
                        if (ruleNames) {
                            message += `\n\nApplied rules: ${ruleNames}`;
                        }
                    }
                    if (result.error && result.error !== true) {
                        message += `\n\nReason: ${result.error}`;
                    }
                    alert(message);

                    // Restore button
                    if (submitButton) {
                        submitButton.disabled = originalDisabled;
                        submitButton.textContent = originalText;
                    }
                    return;
                }

                // Handle allow action (no verification needed)
                if (result.action === 'allow') {
                    console.log('[Relay SDK] Transaction approved without verification');
                    if (result.rules_applied && result.rules_applied.length > 0) {
                        console.log('[Relay SDK] Rules applied:', result.rules_applied);
                    }
                    // Redirect to success page
                    window.location.href = 'success.html';
                    return;
                }

                // Handle optional verify action - give user choice
                if (result.action === 'optional_verify') {
                    const userChoice = await this.showOptionalVerificationModal(result);
                    if (userChoice === 'skip') {
                        console.log('[Relay SDK] User chose to skip verification');
                        // Redirect to success page without verification
                        window.location.href = 'success.html';
                        return;
                    } else if (userChoice === 'verify') {
                        // User chose to verify, proceed with verification
                        const verified = await this.showVerificationModal(result);
                        if (!verified) {
                            // ALWAYS block if verification fails
                            console.log('[Relay SDK] Verification failed - Transaction blocked');
                            alert('Verification failed. Transaction cannot proceed.');

                            // Restore button
                            if (submitButton) {
                                submitButton.disabled = originalDisabled;
                                submitButton.textContent = originalText;
                            }
                            return; // Block transaction
                        }
                    } else {
                        // User cancelled, restore button and return
                        if (submitButton) {
                            submitButton.disabled = originalDisabled;
                            submitButton.textContent = originalText;
                        }
                        return;
                    }
                }

                // Handle verify and force_verify actions (always require verification)
                if (result.action === 'verify' || result.action === 'force_verify') {
                    const verified = await this.showVerificationModal(result);
                    if (!verified) {
                        // ALWAYS block if verification fails, regardless of action type
                        console.log('[Relay SDK] Verification failed - Transaction blocked');
                        alert('Verification failed. Transaction cannot proceed.');

                        // Restore button
                        if (submitButton) {
                            submitButton.disabled = originalDisabled;
                            submitButton.textContent = originalText;
                        }
                        return; // Block transaction - YOU ARE NOT ALLOWED TO PASS
                    }
                }

                // If we get here, allow the submission
                console.log('[Relay SDK] Transaction approved - Redirecting to success page');

                // Redirect to success page with session ID
                window.location.href = `success.html?session=${this.sessionId}`;
            } catch (error) {
                console.error('[Relay SDK] Error during verification:', error);

                // Restore button on error
                if (submitButton) {
                    submitButton.disabled = originalDisabled;
                    submitButton.textContent = originalText;
                }

                // Optionally allow submission on error (fail open)
                alert('Verification service temporarily unavailable. Please try again.');
            }
        }

        async handleButtonClick(event, button) {
            console.log('[Relay SDK] Button click intercepted (no form)');

            const originalText = button.textContent;
            const originalDisabled = button.disabled;

            button.disabled = true;
            button.textContent = 'Verifying...';

            try {
                // Collect data from page inputs
                const formData = await this.collectPageData();

                // Validate cart is not empty and has valid amount
                const cart = JSON.parse(localStorage.getItem('cart')) || [];
                if (cart.length === 0) {
                    console.log('[Relay SDK] Cart is empty - blocking transaction');
                    alert('Your cart is empty. Please add items before checking out.');

                    button.disabled = originalDisabled;
                    button.textContent = originalText;
                    return;
                }

                // Validate amount is greater than 0
                if (formData.amount <= 0) {
                    console.log('[Relay SDK] Invalid amount - blocking transaction');
                    alert('Invalid order amount. Please check your cart and try again.');

                    button.disabled = originalDisabled;
                    button.textContent = originalText;
                    return;
                }

                // Submit to Relay
                const result = await this.submitCheckout(formData);

                console.log('[Relay SDK] Action:', result.action);

                // Handle different actions from rules
                if (result.action === 'deny' || !result.success) {
                    // Show rules information if available
                    let message = 'Transaction blocked by verification rules.';
                    if (result.rules_applied && result.rules_applied.length > 0) {
                        const ruleNames = result.rules_applied
                            .map(rule => rule.name || 'Unnamed Rule')
                            .filter(name => name.trim() !== '')
                            .join(', ');
                        if (ruleNames) {
                            message += `\n\nApplied rules: ${ruleNames}`;
                        }
                    }
                    if (result.error && result.error !== true) {
                        message += `\n\nReason: ${result.error}`;
                    }
                    alert(message);
                    button.disabled = originalDisabled;
                    button.textContent = originalText;
                    return;
                }

                // Handle allow action (no verification needed)
                if (result.action === 'allow') {
                    console.log('[Relay SDK] Transaction approved without verification');
                    if (result.rules_applied && result.rules_applied.length > 0) {
                        console.log('[Relay SDK] Rules applied:', result.rules_applied);
                    }
                    // Redirect to success page
                    window.location.href = 'success.html';
                    return;
                }

                // Show verification modal if needed
                if (result.action === 'verify' || result.action === 'force_verify' || result.action === 'optional_verify') {
                    const verified = await this.showVerificationModal(result);
                    if (!verified) {
                        // ALWAYS block if verification fails, regardless of action type
                        console.log('[Relay SDK] Verification failed - Transaction blocked');
                        alert('Verification failed. Transaction cannot proceed.');

                        button.disabled = originalDisabled;
                        button.textContent = originalText;
                        return; // Block transaction - YOU ARE NOT ALLOWED TO PASS
                    }
                }

                // Transaction approved
                console.log('[Relay SDK] Transaction approved - Redirecting to success page');

                // Redirect to success page with session ID
                window.location.href = `success.html?session=${this.sessionId}`;

            } catch (error) {
                console.error('[Relay SDK] Error during verification:', error);
                button.disabled = originalDisabled;
                button.textContent = originalText;
                alert('Verification service temporarily unavailable. Please try again.');
            }
        }

        async hashSensitiveData(data) {
            // Hash sensitive data using SHA-256
            const encoder = new TextEncoder();
            const dataStr = JSON.stringify(data);
            const dataBuffer = encoder.encode(dataStr);
            const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
            const hashArray = Array.from(new Uint8Array(hashBuffer));
            const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
            return hashHex;
        }

        async collectFormData(form) {
            const data = {
                amount: 0,
                card_hash: null
            };

            // Get card number - try form first, then by ID
            let cardNumber = null;
            const cardInput = document.getElementById('card-number');
            if (cardInput && cardInput.value) {
                cardNumber = cardInput.value;
                console.log('[Relay SDK] Found card number');
            }

            // Get amount from cart
            const cart = JSON.parse(localStorage.getItem('cart')) || [];
            let subtotal = 0;

            // Load products to calculate total
            try {
                const response = await fetch('./products.json');
                const products = await response.json();

                cart.forEach(item => {
                    const product = products.find(p => p.id === item.id);
                    if (product) {
                        subtotal += product.price * item.quantity;
                    }
                });

                const taxes = subtotal * 0.08;
                data.amount = subtotal + taxes;
            } catch (e) {
                console.warn('[Relay SDK] Could not calculate amount:', e);
            }

            // Hash card number
            if (cardNumber) {
                const cleanCardNumber = cardNumber.replace(/\s/g, '');
                data.card_hash = await this.hashSensitiveData({ card: cleanCardNumber });
                console.log('[Relay SDK] Card hash:', data.card_hash);
                console.log('[Relay SDK] Amount:', data.amount);
            } else {
                console.warn('[Relay SDK] No card number found!');
            }

            return data;
        }

        async collectPageData() {
            // Same as collectFormData for simplified version
            return await this.collectFormData(null);
        }

        extractCartItems() {
            // Try to extract cart items from localStorage or page
            try {
                // Check localStorage for cart data
                const cartData = localStorage.getItem('cart');
                if (cartData) {
                    const cart = JSON.parse(cartData);
                    if (Array.isArray(cart)) {
                        return cart.map(item => ({
                            id: item.id,
                            quantity: item.quantity,
                            name: item.name || item.product_name,
                            price: item.price
                        }));
                    }
                }

                // Try to find items in the DOM
                const items = [];
                const itemElements = document.querySelectorAll('[data-product-id], [data-item-id]');
                itemElements.forEach(el => {
                    const id = el.getAttribute('data-product-id') || el.getAttribute('data-item-id');
                    const quantity = el.getAttribute('data-quantity') || 1;
                    const name = el.getAttribute('data-product-name') || el.textContent.trim();
                    const price = el.getAttribute('data-price');

                    if (id) {
                        items.push({ id, quantity: parseInt(quantity), name, price: parseFloat(price) });
                    }
                });

                return items;
            } catch (e) {
                console.warn('[Relay SDK] Could not extract cart items:', e);
                return [];
            }
        }

        async submitCheckout(formData) {
            // Send checkout data to Relay
            const payload = {
                session_id: this.sessionId,
                api_key: this.apiKey,
                amount: formData.amount || 0,
                card_hash: formData.card_hash
            };

            console.log('[Relay SDK] Submitting checkout:', payload);

            try {
                const response = await fetch(this.apiEndpoint + '/checkout', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(payload)
                });

                const result = await response.json();

                if (!response.ok) {
                    console.error('[Relay SDK] API Error:', result);
                    // For 403 responses (denied transactions), return the result instead of throwing
                    if (response.status === 403) {
                        return {
                            success: false,
                            action: 'deny',
                            error: result.error || 'Transaction denied',
                            rules_applied: result.rules_applied || []
                        };
                    }
                    throw new Error(result.error || 'API request failed');
                }

                return result;
            } catch (error) {
                console.error('[Relay SDK] Error submitting checkout:', error);

                // Fail open - allow transaction but log error
                return {
                    action: 'allow',
                    error: true
                };
            }
        }

        async autoVerifyWithRegisteredPhone(modal, registeredPhone, resolve) {
            // Auto-send code to registered phone
            modal.innerHTML = `
                <div style="
                    position: fixed;
                    top: 0;
                    left: 0;
                    right: 0;
                    bottom: 0;
                    background: rgba(0,0,0,0.5);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    z-index: 10000;
                ">
                    <div style="
                        background: white;
                        border-radius: 12px;
                        padding: 24px;
                        max-width: 400px;
                        box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1);
                    ">
                        <h2 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #1434CB;">
                            📱 Welcome Back!
                        </h2>
                        <p style="margin: 0 0 16px 0; color: #6b7280; line-height: 1.5;">
                            We're sending a verification code to your registered number:
                        </p>
                        <p style="margin: 0 0 24px 0; font-weight: 600; text-align: center; font-size: 18px;">
                            ${registeredPhone}
                        </p>
                        <div style="text-align: center;">
                            <div style="display: inline-block; padding: 12px; border-radius: 50%; background: #f0fdf4;">
                                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2">
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                                </svg>
                            </div>
                            <p style="margin-top: 16px; color: #6b7280; font-size: 14px;">Sending code...</p>
                        </div>
                    </div>
                </div>
            `;

            // Auto-send the code (don't send phone - backend will use registered phone)
            try {
                const response = await fetch(this.apiEndpoint + '/startverify', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        session_id: this.sessionId,
                        method: 'phone'
                        // Phone number intentionally omitted - backend uses registered phone from session
                    })
                });

                const result = await response.json();

                if (result.success) {
                    // Show code input after a brief delay
                    setTimeout(() => {
                        this.showCodeInput(modal, registeredPhone, resolve);
                    }, 1000);
                } else {
                    alert('Failed to send verification code: ' + (result.error || 'Unknown error'));
                    document.body.removeChild(modal);
                    resolve(false);
                }
            } catch (error) {
                console.error('[Relay SDK] Error sending code:', error);
                alert('Failed to send verification code. Please try again.');
                document.body.removeChild(modal);
                resolve(false);
            }
        }

        showCodeInput(modal, phone, resolve) {
            // Show the code input screen
            modal.innerHTML = `
                <div style="
                    position: fixed;
                    top: 0;
                    left: 0;
                    right: 0;
                    bottom: 0;
                    background: rgba(0,0,0,0.5);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    z-index: 10000;
                ">
                    <div style="
                        background: white;
                        border-radius: 12px;
                        padding: 24px;
                        max-width: 400px;
                        box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1);
                    ">
                        <h2 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #1434CB;">
                            ✅ Enter Verification Code
                        </h2>
                        <p style="margin: 0 0 16px 0; color: #6b7280; line-height: 1.5;">
                            We sent a 6-digit code to <strong>${phone}</strong>. Please enter it below.
                        </p>
                        <div style="display: flex; gap: 8px; justify-content: center; margin-bottom: 16px;">
                            ${Array.from({ length: 6 }, (_, i) => `
                                <input type="text" maxlength="1" class="code-digit" data-index="${i}" 
                                    style="
                                        width: 50px;
                                        height: 56px;
                                        text-align: center;
                                        font-size: 24px;
                                        font-weight: 600;
                                        border: 2px solid #e5e7eb;
                                        border-radius: 8px;
                                        box-sizing: border-box;
                                        font-family: monospace;
                                    "
                                />
                            `).join('')}
                        </div>
                        <div id="relay-error" style="
                            color: #ef4444;
                            font-size: 14px;
                            margin-bottom: 12px;
                            display: none;
                        "></div>
                        <div style="display: flex; gap: 12px;">
                            <button id="relay-verify-code" style="
                                flex: 1;
                                background: #1434CB;
                                color: white;
                                border: none;
                                padding: 12px 24px;
                                border-radius: 8px;
                                font-weight: 600;
                                cursor: pointer;
                            ">Verify</button>
                            <button id="relay-cancel" style="
                                flex: 1;
                                background: #f3f4f6;
                                color: #374151;
                                border: none;
                                padding: 12px 24px;
                                border-radius: 8px;
                                font-weight: 600;
                                cursor: pointer;
                            ">Cancel</button>
                        </div>
                    </div>
                </div>
            `;

            const codeInputs = modal.querySelectorAll('.code-digit');
            const verifyButton = modal.querySelector('#relay-verify-code');
            const cancelButton = modal.querySelector('#relay-cancel');
            const errorDiv = modal.querySelector('#relay-error');

            // Auto-focus first input
            setTimeout(() => codeInputs[0].focus(), 100);

            // Handle input on each digit box
            codeInputs.forEach((input, index) => {
                input.addEventListener('input', (e) => {
                    e.target.value = e.target.value.replace(/\D/g, '');
                    if (e.target.value && index < 5) {
                        codeInputs[index + 1].focus();
                    }
                });

                input.addEventListener('keydown', (e) => {
                    if (e.key === 'Backspace' && !e.target.value && index > 0) {
                        codeInputs[index - 1].focus();
                    }
                    if (e.key === 'Enter') {
                        verifyButton.click();
                    }
                });

                input.addEventListener('paste', (e) => {
                    e.preventDefault();
                    const pastedData = e.clipboardData.getData('text').replace(/\D/g, '');
                    const digits = pastedData.split('').slice(0, 6);

                    digits.forEach((digit, idx) => {
                        if (codeInputs[idx]) {
                            codeInputs[idx].value = digit;
                        }
                    });

                    const nextEmpty = digits.length < 6 ? digits.length : 5;
                    codeInputs[nextEmpty].focus();
                });
            });

            verifyButton.addEventListener('click', async () => {
                const code = Array.from(codeInputs).map(input => input.value).join('');

                if (!code || code.length !== 6) {
                    errorDiv.textContent = 'Please enter all 6 digits';
                    errorDiv.style.display = 'block';
                    return;
                }

                verifyButton.disabled = true;
                verifyButton.textContent = 'Verifying...';
                errorDiv.style.display = 'none';

                try {
                    const response = await fetch(this.apiEndpoint + '/verify', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                            session_id: this.sessionId,
                            code: code
                        })
                    });

                    const result = await response.json();

                    if (result.success) {
                        console.log('[Relay SDK] Verification successful!');
                        document.body.removeChild(modal);
                        resolve(true);
                    } else {
                        errorDiv.textContent = result.error || 'Invalid verification code';
                        errorDiv.style.display = 'block';
                        verifyButton.disabled = false;
                        verifyButton.textContent = 'Verify';
                        codeInputs.forEach(input => input.value = '');
                        codeInputs[0].focus();
                    }
                } catch (error) {
                    console.error('[Relay SDK] Error verifying code:', error);
                    errorDiv.textContent = 'Verification failed. Please try again.';
                    errorDiv.style.display = 'block';
                    verifyButton.disabled = false;
                    verifyButton.textContent = 'Verify';
                }
            });

            cancelButton.addEventListener('click', () => {
                document.body.removeChild(modal);
                resolve(false);
            });
        }

        async showOptionalVerificationModal(result) {
            return new Promise((resolve) => {
                console.log('[Relay SDK] Showing optional verification modal');

                // Create modal
                const modal = document.createElement('div');
                modal.id = 'relay-optional-verification-modal';
                modal.className = 'fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50';
                modal.innerHTML = `
                    <div class="bg-white rounded-xl p-8 max-w-md w-full mx-4 shadow-xl">
                        <div class="text-center">
                            <!-- Icon -->
                            <div class="w-16 h-16 mx-auto mb-4 rounded-full bg-blue-100 flex items-center justify-center">
                                <svg class="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path>
                                </svg>
                            </div>
                            
                            <!-- Title -->
                            <h3 class="text-xl font-bold text-gray-900 mb-2">Optional Verification</h3>
                            <p class="text-gray-600 mb-6">
                                You can choose to verify your identity for added security, or proceed without verification.
                            </p>
                            
                            <!-- Buttons -->
                            <div class="space-y-3">
                                <button id="relay-verify-btn" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-6 rounded-lg transition-colors">
                                    Verify Identity
                                </button>
                                <button id="relay-skip-btn" class="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-3 px-6 rounded-lg transition-colors">
                                    Skip Verification
                                </button>
                                <button id="relay-cancel-btn" class="w-full text-gray-500 hover:text-gray-700 py-2 px-4 transition-colors">
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                `;

                // Add event listeners
                modal.querySelector('#relay-verify-btn').addEventListener('click', () => {
                    document.body.removeChild(modal);
                    resolve('verify');
                });

                modal.querySelector('#relay-skip-btn').addEventListener('click', () => {
                    document.body.removeChild(modal);
                    resolve('skip');
                });

                modal.querySelector('#relay-cancel-btn').addEventListener('click', () => {
                    document.body.removeChild(modal);
                    resolve('cancel');
                });

                // Close on backdrop click
                modal.addEventListener('click', (e) => {
                    if (e.target === modal) {
                        document.body.removeChild(modal);
                        resolve('cancel');
                    }
                });

                // Add to DOM
                document.body.appendChild(modal);
            });
        }

        async showVerificationModal(result) {
            return new Promise((resolve) => {
                // Check verification options
                const verificationOptions = result.verification_options || [];
                const hasExistingIdentity = result.has_existing_identity;
                const registeredPhone = result.registered_phone;

                console.log('[Relay SDK] Verification options:', verificationOptions);
                console.log('[Relay SDK] Has existing identity:', hasExistingIdentity);
                console.log('[Relay SDK] Registered phone:', registeredPhone);
                console.log('[Relay SDK] WebAuthn available:', this.webAuthnAvailable);

                // Filter out webauthn if browser doesn't support it
                const availableOptions = verificationOptions.filter(option => {
                    if (option === 'webauthn') {
                        return this.webAuthnAvailable;
                    }
                    return true;
                });

                console.log('[Relay SDK] Available options after filtering:', availableOptions);

                // Create modal
                const modal = document.createElement('div');
                modal.id = 'relay-verification-modal';

                // Step 0: Show method selection if multiple options available
                const showMethodSelection = () => {
                    modal.innerHTML = `
                    <div style="
                        position: fixed;
                        top: 0;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        background: rgba(0,0,0,0.5);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        z-index: 10000;
                    ">
                        <div style="
                            background: white;
                            border-radius: 12px;
                            padding: 24px;
                            max-width: 400px;
                            box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1);
                        ">
                            <h2 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #1434CB;">
                                    🔐 Choose Verification Method
                            </h2>
                            <p style="margin: 0 0 24px 0; color: #6b7280; line-height: 1.5;">
                                    Select how you'd like to verify this purchase:
                                </p>
                                <div style="display: flex; flex-direction: column; gap: 12px;">
                                    ${availableOptions.includes('webauthn') ? `
                                        <button id="relay-select-webauthn" style="
                                            background: linear-gradient(135deg, #1434CB 0%, #0f2a9d 100%);
                                            color: white;
                                            border: none;
                                            padding: 16px;
                                            border-radius: 8px;
                                            font-weight: 600;
                                            cursor: pointer;
                                            display: flex;
                                            align-items: center;
                                            gap: 12px;
                                            transition: transform 0.2s;
                                        ">
                                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                                                <path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>
                                            </svg>
                                            <div style="text-align: left;">
                                                <div style="font-size: 16px;">Biometric / Security Key</div>
                                                <div style="font-size: 12px; opacity: 0.9;">Face ID, Touch ID, or security key</div>
                                            </div>
                                        </button>
                                    ` : ''}
                                    ${availableOptions.includes('phone') ? `
                                        <button id="relay-select-phone" style="
                                            background: white;
                                            color: #1434CB;
                                            border: 2px solid #1434CB;
                                            padding: 16px;
                                            border-radius: 8px;
                                            font-weight: 600;
                                            cursor: pointer;
                                            display: flex;
                                            align-items: center;
                                            gap: 12px;
                                            transition: transform 0.2s;
                                        ">
                                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                                <rect x="5" y="2" width="14" height="20" rx="2" ry="2"/>
                                                <line x1="12" y1="18" x2="12.01" y2="18"/>
                                            </svg>
                                            <div style="text-align: left;">
                                                <div style="font-size: 16px;">Text Message (SMS)</div>
                                                <div style="font-size: 12px; opacity: 0.7;">Receive a code via SMS</div>
                                            </div>
                                        </button>
                                    ` : ''}
                                    <button id="relay-cancel-method" style="
                                        background: #f3f4f6;
                                        color: #374151;
                                        border: none;
                                        padding: 12px;
                                        border-radius: 8px;
                                        font-weight: 600;
                                        cursor: pointer;
                                        margin-top: 8px;
                                    ">Cancel</button>
                                </div>
                            </div>
                        </div>
                    `;

                    // Add event listeners
                    const webauthnBtn = modal.querySelector('#relay-select-webauthn');
                    if (webauthnBtn) {
                        webauthnBtn.addEventListener('click', () => {
                            if (hasExistingIdentity) {
                                // Returning user - authenticate
                                this.performWebAuthnAuth(modal, resolve);
                            } else {
                                // New user - register
                                this.performWebAuthnRegistration(modal, resolve);
                            }
                        });
                        webauthnBtn.addEventListener('mouseenter', (e) => {
                            e.target.style.transform = 'scale(1.02)';
                        });
                        webauthnBtn.addEventListener('mouseleave', (e) => {
                            e.target.style.transform = 'scale(1)';
                        });
                    }

                    const phoneBtn = modal.querySelector('#relay-select-phone');
                    if (phoneBtn) {
                        phoneBtn.addEventListener('click', () => {
                            if (registeredPhone && hasExistingIdentity) {
                                this.autoVerifyWithRegisteredPhone(modal, registeredPhone, resolve);
                            } else {
                                showPhoneInput();
                            }
                        });
                        phoneBtn.addEventListener('mouseenter', (e) => {
                            e.target.style.transform = 'scale(1.02)';
                        });
                        phoneBtn.addEventListener('mouseleave', (e) => {
                            e.target.style.transform = 'scale(1)';
                        });
                    }

                    const cancelBtn = modal.querySelector('#relay-cancel-method');
                    cancelBtn.addEventListener('click', () => {
                        document.body.removeChild(modal);
                        resolve(false);
                    });
                };

                // Step 1: Show phone input (for new users or those setting up)
                const showPhoneInput = () => {
                    modal.innerHTML = `
                    <div style="
                        position: fixed;
                        top: 0;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        background: rgba(0,0,0,0.5);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        z-index: 10000;
                    ">
                        <div style="
                            background: white;
                            border-radius: 12px;
                            padding: 24px;
                            max-width: 400px;
                            box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1);
                        ">
                            <h2 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #1434CB;">
                                    📱 Phone Verification
                            </h2>
                                <p style="margin: 0 0 16px 0; color: #6b7280; line-height: 1.5;">
                                    ${hasExistingIdentity ?
                            'Please verify your phone number to complete this purchase.' :
                            'To secure your purchase, please enter your phone number. We\'ll send you a verification code.'
                        }
                                </p>
                                <input 
                                    type="tel" 
                                    id="relay-phone-input" 
                                    placeholder="+1 (555) 123-4567"
                                    style="
                                        width: 100%;
                                        padding: 12px;
                                        border: 2px solid #e5e7eb;
                                        border-radius: 8px;
                                        font-size: 16px;
                                        margin-bottom: 16px;
                                        box-sizing: border-box;
                                    "
                                />
                                <div id="relay-error" style="
                                    color: #ef4444;
                                    font-size: 14px;
                                    margin-bottom: 12px;
                                    display: none;
                                "></div>
                            <div style="display: flex; gap: 12px;">
                                    <button id="relay-send-code" style="
                                    flex: 1;
                                    background: #1434CB;
                                    color: white;
                                    border: none;
                                    padding: 12px 24px;
                                    border-radius: 8px;
                                    font-weight: 600;
                                    cursor: pointer;
                                    ">Send Code</button>
                                <button id="relay-cancel" style="
                                    flex: 1;
                                    background: #f3f4f6;
                                    color: #374151;
                                    border: none;
                                    padding: 12px 24px;
                                    border-radius: 8px;
                                    font-weight: 600;
                                    cursor: pointer;
                                ">Cancel</button>
                            </div>
                        </div>
                    </div>
                `;

                    const phoneInput = modal.querySelector('#relay-phone-input');
                    const sendButton = modal.querySelector('#relay-send-code');
                    const cancelButton = modal.querySelector('#relay-cancel');
                    const errorDiv = modal.querySelector('#relay-error');

                    sendButton.addEventListener('click', async () => {
                        const phone = phoneInput.value.trim();

                        // Basic phone validation
                        if (!phone) {
                            errorDiv.textContent = 'Please enter a phone number';
                            errorDiv.style.display = 'block';
                            return;
                        }

                        // Format phone to E.164 if needed (basic)
                        let formattedPhone = phone.replace(/\D/g, '');
                        if (!formattedPhone.startsWith('1') && formattedPhone.length === 10) {
                            formattedPhone = '1' + formattedPhone;
                        }
                        formattedPhone = '+' + formattedPhone;

                        // Disable button and show loading
                        sendButton.disabled = true;
                        sendButton.textContent = 'Sending...';
                        errorDiv.style.display = 'none';

                        try {
                            // Call startverify endpoint
                            const response = await fetch(this.apiEndpoint + '/startverify', {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                },
                                body: JSON.stringify({
                                    session_id: this.sessionId,
                                    method: 'phone',
                                    phone: formattedPhone
                                })
                            });

                            const result = await response.json();

                            if (result.success) {
                                // Move to code input step
                                showCodeInput(formattedPhone);
                            } else {
                                errorDiv.textContent = result.error || 'Failed to send verification code';
                                errorDiv.style.display = 'block';
                                sendButton.disabled = false;
                                sendButton.textContent = 'Send Code';
                            }
                        } catch (error) {
                            console.error('[Relay SDK] Error sending code:', error);
                            errorDiv.textContent = 'Failed to send verification code. Please try again.';
                            errorDiv.style.display = 'block';
                            sendButton.disabled = false;
                            sendButton.textContent = 'Send Code';
                        }
                    });

                    cancelButton.addEventListener('click', () => {
                        document.body.removeChild(modal);
                        resolve(false);
                    });

                    // Allow Enter key to submit
                    phoneInput.addEventListener('keypress', (e) => {
                        if (e.key === 'Enter') {
                            sendButton.click();
                        }
                    });
                };

                // Step 2: Show code input
                const showCodeInput = (phone) => {
                    modal.innerHTML = `
                        <div style="
                            position: fixed;
                            top: 0;
                            left: 0;
                            right: 0;
                            bottom: 0;
                            background: rgba(0,0,0,0.5);
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            z-index: 10000;
                        ">
                            <div style="
                                background: white;
                                border-radius: 12px;
                                padding: 24px;
                                max-width: 400px;
                                box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1);
                            ">
                                <h2 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #1434CB;">
                                    ✅ Enter Verification Code
                                </h2>
                                <p style="margin: 0 0 16px 0; color: #6b7280; line-height: 1.5;">
                                    We sent a 6-digit code to <strong>${phone}</strong>. Please enter it below.
                                </p>
                                <div style="display: flex; gap: 8px; justify-content: center; margin-bottom: 16px;">
                                    <input type="text" maxlength="1" class="code-digit" data-index="0" 
                                        style="
                                            width: 50px;
                                            height: 56px;
                                            text-align: center;
                                            font-size: 24px;
                                            font-weight: 600;
                                            border: 2px solid #e5e7eb;
                                            border-radius: 8px;
                                            box-sizing: border-box;
                                            font-family: monospace;
                                        "
                                    />
                                    <input type="text" maxlength="1" class="code-digit" data-index="1" 
                                        style="
                                            width: 50px;
                                            height: 56px;
                                            text-align: center;
                                            font-size: 24px;
                                            font-weight: 600;
                                            border: 2px solid #e5e7eb;
                                            border-radius: 8px;
                                            box-sizing: border-box;
                                            font-family: monospace;
                                        "
                                    />
                                    <input type="text" maxlength="1" class="code-digit" data-index="2" 
                                        style="
                                            width: 50px;
                                            height: 56px;
                                            text-align: center;
                                            font-size: 24px;
                                            font-weight: 600;
                                            border: 2px solid #e5e7eb;
                                            border-radius: 8px;
                                            box-sizing: border-box;
                                            font-family: monospace;
                                        "
                                    />
                                    <input type="text" maxlength="1" class="code-digit" data-index="3" 
                                        style="
                                            width: 50px;
                                            height: 56px;
                                            text-align: center;
                                            font-size: 24px;
                                            font-weight: 600;
                                            border: 2px solid #e5e7eb;
                                            border-radius: 8px;
                                            box-sizing: border-box;
                                            font-family: monospace;
                                        "
                                    />
                                    <input type="text" maxlength="1" class="code-digit" data-index="4" 
                                        style="
                                            width: 50px;
                                            height: 56px;
                                            text-align: center;
                                            font-size: 24px;
                                            font-weight: 600;
                                            border: 2px solid #e5e7eb;
                                            border-radius: 8px;
                                            box-sizing: border-box;
                                            font-family: monospace;
                                        "
                                    />
                                    <input type="text" maxlength="1" class="code-digit" data-index="5" 
                                        style="
                                            width: 50px;
                                            height: 56px;
                                            text-align: center;
                                            font-size: 24px;
                                            font-weight: 600;
                                            border: 2px solid #e5e7eb;
                                            border-radius: 8px;
                                            box-sizing: border-box;
                                            font-family: monospace;
                                        "
                                    />
                                </div>
                                <div id="relay-error" style="
                                    color: #ef4444;
                                    font-size: 14px;
                                    margin-bottom: 12px;
                                    display: none;
                                "></div>
                                <div style="display: flex; gap: 12px;">
                                    <button id="relay-verify-code" style="
                                        flex: 1;
                                        background: #1434CB;
                                        color: white;
                                        border: none;
                                        padding: 12px 24px;
                                        border-radius: 8px;
                                        font-weight: 600;
                                        cursor: pointer;
                                    ">Verify</button>
                                    <button id="relay-back" style="
                                        flex: 1;
                                        background: #f3f4f6;
                                        color: #374151;
                                        border: none;
                                        padding: 12px 24px;
                                        border-radius: 8px;
                                        font-weight: 600;
                                        cursor: pointer;
                                    ">Back</button>
                                </div>
                            </div>
                        </div>
                    `;

                    const codeInputs = modal.querySelectorAll('.code-digit');
                    const verifyButton = modal.querySelector('#relay-verify-code');
                    const backButton = modal.querySelector('#relay-back');
                    const errorDiv = modal.querySelector('#relay-error');

                    // Auto-focus first input
                    setTimeout(() => codeInputs[0].focus(), 100);

                    // Handle input on each digit box
                    codeInputs.forEach((input, index) => {
                        input.addEventListener('input', (e) => {
                            // Only allow numbers
                            e.target.value = e.target.value.replace(/\D/g, '');

                            // Auto-focus next input
                            if (e.target.value && index < 5) {
                                codeInputs[index + 1].focus();
                            }
                        });

                        input.addEventListener('keydown', (e) => {
                            // Handle backspace to go to previous input
                            if (e.key === 'Backspace' && !e.target.value && index > 0) {
                                codeInputs[index - 1].focus();
                            }

                            // Handle Enter to submit
                            if (e.key === 'Enter') {
                                verifyButton.click();
                            }
                        });

                        // Handle paste
                        input.addEventListener('paste', (e) => {
                            e.preventDefault();
                            const pastedData = e.clipboardData.getData('text').replace(/\D/g, '');
                            const digits = pastedData.split('').slice(0, 6);

                            digits.forEach((digit, idx) => {
                                if (codeInputs[idx]) {
                                    codeInputs[idx].value = digit;
                                }
                            });

                            // Focus the next empty input or last input
                            const nextEmpty = digits.length < 6 ? digits.length : 5;
                            codeInputs[nextEmpty].focus();
                        });
                    });

                    verifyButton.addEventListener('click', async () => {
                        const code = Array.from(codeInputs).map(input => input.value).join('');

                        if (!code || code.length !== 6) {
                            errorDiv.textContent = 'Please enter all 6 digits';
                            errorDiv.style.display = 'block';
                            return;
                        }

                        // Disable button and show loading
                        verifyButton.disabled = true;
                        verifyButton.textContent = 'Verifying...';
                        errorDiv.style.display = 'none';

                        try {
                            // Call verify endpoint
                            const response = await fetch(this.apiEndpoint + '/verify', {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                },
                                body: JSON.stringify({
                                    session_id: this.sessionId,
                                    code: code
                                })
                            });

                            const result = await response.json();

                            if (result.success) {
                                console.log('[Relay SDK] Verification successful!');
                                document.body.removeChild(modal);
                                resolve(true);
                            } else {
                                errorDiv.textContent = result.error || 'Invalid verification code';
                                errorDiv.style.display = 'block';
                                verifyButton.disabled = false;
                                verifyButton.textContent = 'Verify';
                                codeInputs.forEach(input => input.value = '');
                                codeInputs[0].focus();
                            }
                        } catch (error) {
                            console.error('[Relay SDK] Error verifying code:', error);
                            errorDiv.textContent = 'Verification failed. Please try again.';
                            errorDiv.style.display = 'block';
                            verifyButton.disabled = false;
                            verifyButton.textContent = 'Verify';
                        }
                    });

                    backButton.addEventListener('click', () => {
                        showPhoneInput();
                    });
                };

                // Start the flow
                document.body.appendChild(modal);

                // Determine which screen to show
                if (availableOptions.length > 1) {
                    // Multiple options - show selection screen
                    showMethodSelection();
                } else if (availableOptions.includes('webauthn')) {
                    // Only WebAuthn available
                    if (hasExistingIdentity) {
                        this.performWebAuthnAuth(modal, resolve);
                    } else {
                        this.performWebAuthnRegistration(modal, resolve);
                    }
                } else if (availableOptions.includes('phone')) {
                    // Only phone available
                    if (registeredPhone && hasExistingIdentity) {
                        console.log('[Relay SDK] Using registered phone for returning customer');
                        this.autoVerifyWithRegisteredPhone(modal, registeredPhone, resolve);
                    } else {
                        showPhoneInput();
                    }
                } else {
                    // Fallback for unsupported methods
                    modal.innerHTML = `
                        <div style="
                            position: fixed;
                            top: 0;
                            left: 0;
                            right: 0;
                            bottom: 0;
                            background: rgba(0,0,0,0.5);
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            z-index: 10000;
                        ">
                            <div style="
                                background: white;
                                border-radius: 12px;
                                padding: 24px;
                                max-width: 400px;
                                box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1);
                            ">
                                <h2 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #ef4444;">
                                    Verification Not Available
                                </h2>
                                <p style="margin: 0 0 24px 0; color: #6b7280; line-height: 1.5;">
                                    No supported verification methods are available at this time.
                                </p>
                                <button id="relay-close" style="
                                    width: 100%;
                                    background: #f3f4f6;
                                    color: #374151;
                                    border: none;
                                    padding: 12px 24px;
                                    border-radius: 8px;
                                    font-weight: 600;
                                    cursor: pointer;
                                ">Close</button>
                            </div>
                        </div>
                    `;

                    modal.querySelector('#relay-close').addEventListener('click', () => {
                        document.body.removeChild(modal);
                        resolve(false);
                    });
                }
            });
        }

        collectDeviceFingerprint() {
            this.deviceFingerprint = {
                userAgent: navigator.userAgent,
                language: navigator.language,
                platform: navigator.platform,
                screenResolution: `${screen.width}x${screen.height}`,
                colorDepth: screen.colorDepth,
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                cookiesEnabled: navigator.cookieEnabled,
                doNotTrack: navigator.doNotTrack,
                plugins: Array.from(navigator.plugins || []).map(p => p.name),
                canvas: this.getCanvasFingerprint()
            };
        }

        getCanvasFingerprint() {
            try {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                ctx.textBaseline = 'top';
                ctx.font = '14px Arial';
                ctx.fillText('Relay SDK', 2, 2);
                return canvas.toDataURL().slice(-50);
            } catch (e) {
                return null;
            }
        }

        generateSessionId() {
            return 'relay_session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        }

        // ============================================================================
        // WEBAUTHN METHODS
        // ============================================================================

        async performWebAuthnRegistration(modal, resolve) {
            console.log('[Relay SDK] Starting WebAuthn registration...');

            modal.innerHTML = `
                <div style="
                    position: fixed;
                    top: 0;
                    left: 0;
                    right: 0;
                    bottom: 0;
                    background: rgba(0,0,0,0.5);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    z-index: 10000;
                ">
                    <div style="
                        background: white;
                        border-radius: 12px;
                        padding: 24px;
                        max-width: 400px;
                        box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1);
                        text-align: center;
                    ">
                        <div style="display: inline-block; padding: 12px; border-radius: 50%; background: #dbeafe; margin-bottom: 16px;">
                            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#1434CB" stroke-width="2">
                                <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                                <path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>
                            </svg>
                        </div>
                        <h2 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #1434CB;">
                            Set Up Biometric Verification
                        </h2>
                        <p style="margin: 0 0 24px 0; color: #6b7280; line-height: 1.5;">
                            Use your fingerprint, face, or security key to quickly verify future purchases.
                        </p>
                        <div id="relay-webauthn-status" style="color: #6b7280; font-size: 14px; margin-bottom: 16px;">
                            Waiting for device...
                        </div>
                    </div>
                </div>
            `;

            try {
                // Get registration options from server
                const optionsResponse = await fetch(this.apiEndpoint + '/webauthn/register-options', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ session_id: this.sessionId })
                });

                const options = await optionsResponse.json();

                if (!options || options.error) {
                    throw new Error(options.error || 'Failed to get registration options');
                }

                // Convert base64 strings to ArrayBuffers
                options.challenge = this.base64ToArrayBuffer(options.challenge);
                options.user.id = this.base64ToArrayBuffer(options.user.id);
                if (options.excludeCredentials) {
                    options.excludeCredentials = options.excludeCredentials.map(cred => ({
                        ...cred,
                        id: this.base64ToArrayBuffer(cred.id)
                    }));
                }

                // Create credential
                console.log('[Relay SDK] Calling navigator.credentials.create...');
                const credential = await navigator.credentials.create({ publicKey: options });

                if (!credential) {
                    throw new Error('No credential returned');
                }

                console.log('[Relay SDK] Credential created, sending to server...');

                // Prepare credential for server
                const credentialJSON = {
                    id: credential.id,
                    rawId: this.arrayBufferToBase64(credential.rawId),
                    response: {
                        clientDataJSON: this.arrayBufferToBase64(credential.response.clientDataJSON),
                        attestationObject: this.arrayBufferToBase64(credential.response.attestationObject)
                    },
                    type: credential.type
                };

                // Send to server for verification
                const verifyResponse = await fetch(this.apiEndpoint + '/webauthn/register-verify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        session_id: this.sessionId,
                        credential: credentialJSON
                    })
                });

                const result = await verifyResponse.json();

                if (result.success) {
                    console.log('[Relay SDK] WebAuthn registration successful!');
                    document.body.removeChild(modal);
                    resolve(true);
                } else {
                    throw new Error(result.error || 'Verification failed');
                }
            } catch (error) {
                console.error('[Relay SDK] WebAuthn registration error:', error);
                alert('Biometric verification setup failed: ' + error.message);
                document.body.removeChild(modal);
                resolve(false);
            }
        }

        async performWebAuthnAuth(modal, resolve) {
            console.log('[Relay SDK] Starting WebAuthn authentication...');

            modal.innerHTML = `
                <div style="
                    position: fixed;
                    top: 0;
                    left: 0;
                    right: 0;
                    bottom: 0;
                    background: rgba(0,0,0,0.5);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    z-index: 10000;
                ">
                    <div style="
                        background: white;
                        border-radius: 12px;
                        padding: 24px;
                        max-width: 400px;
                        box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1);
                        text-align: center;
                    ">
                        <div style="display: inline-block; padding: 12px; border-radius: 50%; background: #d1fae5; margin-bottom: 16px;">
                            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2">
                                <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                                <path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>
                            </svg>
                        </div>
                        <h2 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #1434CB;">
                            Welcome Back!
                        </h2>
                        <p style="margin: 0 0 24px 0; color: #6b7280; line-height: 1.5;">
                            Verify with your fingerprint, face, or security key to continue.
                        </p>
                        <div id="relay-webauthn-status" style="color: #6b7280; font-size: 14px; margin-bottom: 16px;">
                            Waiting for device...
                        </div>
                    </div>
                </div>
            `;

            try {
                // Get authentication options from server
                const optionsResponse = await fetch(this.apiEndpoint + '/webauthn/auth-options', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ session_id: this.sessionId })
                });

                const options = await optionsResponse.json();

                if (!options || options.error) {
                    throw new Error(options.error || 'Failed to get authentication options');
                }

                // Convert base64 strings to ArrayBuffers
                options.challenge = this.base64ToArrayBuffer(options.challenge);
                if (options.allowCredentials) {
                    options.allowCredentials = options.allowCredentials.map(cred => ({
                        ...cred,
                        id: this.base64ToArrayBuffer(cred.id)
                    }));
                }

                // Get credential
                console.log('[Relay SDK] Calling navigator.credentials.get...');
                const assertion = await navigator.credentials.get({ publicKey: options });

                if (!assertion) {
                    throw new Error('No assertion returned');
                }

                console.log('[Relay SDK] Assertion received, sending to server...');

                // Prepare assertion for server
                const assertionJSON = {
                    id: assertion.id,
                    rawId: this.arrayBufferToBase64(assertion.rawId),
                    response: {
                        clientDataJSON: this.arrayBufferToBase64(assertion.response.clientDataJSON),
                        authenticatorData: this.arrayBufferToBase64(assertion.response.authenticatorData),
                        signature: this.arrayBufferToBase64(assertion.response.signature),
                        userHandle: assertion.response.userHandle ?
                            this.arrayBufferToBase64(assertion.response.userHandle) : null
                    },
                    type: assertion.type
                };

                // Send to server for verification
                const verifyResponse = await fetch(this.apiEndpoint + '/webauthn/auth-verify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        session_id: this.sessionId,
                        credential: assertionJSON
                    })
                });

                const result = await verifyResponse.json();

                if (result.success) {
                    console.log('[Relay SDK] WebAuthn authentication successful!');
                    document.body.removeChild(modal);
                    resolve(true);
                } else {
                    throw new Error(result.error || 'Verification failed');
                }
            } catch (error) {
                console.error('[Relay SDK] WebAuthn authentication error:', error);
                alert('Biometric verification failed: ' + error.message);
                document.body.removeChild(modal);
                resolve(false);
            }
        }

        // Helper functions for WebAuthn
        base64ToArrayBuffer(base64) {
            const binaryString = atob(base64.replace(/-/g, '+').replace(/_/g, '/'));
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i);
            }
            return bytes.buffer;
        }

        arrayBufferToBase64(buffer) {
            const bytes = new Uint8Array(buffer);
            let binary = '';
            for (let i = 0; i < bytes.byteLength; i++) {
                binary += String.fromCharCode(bytes[i]);
            }
            return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
        }

        // Public API for manual attachment
        static attach(formSelector, apiKey) {
            const form = document.querySelector(formSelector);
            if (!form) {
                console.error('[Relay SDK] Form not found:', formSelector);
                return;
            }

            const sdk = new RelaySDK(apiKey);
            sdk.enhanceForm(form);
        }
    }

    // Auto-initialize from script tag
    const scriptTag = document.currentScript || document.querySelector('script[data-relay-key]');
    const apiKey = scriptTag?.getAttribute('data-relay-key');
    const apiEndpoint = scriptTag?.getAttribute('data-relay-endpoint');

    if (apiKey) {
        window.Relay = new RelaySDK(apiKey, apiEndpoint);
    } else {
        console.warn('[Relay SDK] No API key found. Use data-relay-key attribute or manually initialize.');

        // Expose constructor for manual initialization
        window.Relay = RelaySDK;
    }
})();