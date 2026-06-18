window.copyCode = function (button) {
    const wrapper = button.closest('.code-wrapper');
    const codeContent = wrapper.querySelector('.code-content').innerText;
    navigator.clipboard.writeText(codeContent).then(() => {
        const originalHtml = button.innerHTML;
        button.innerHTML = '<i class="bi bi-check2"></i> Copied!';
        setTimeout(() => {
            button.innerHTML = originalHtml;
        }, 2000);
    }).catch(err => {
        console.error('Failed to copy code: ', err);
    });
};

// ============================================================
// Google Identity Services — global callback
// Called by the Google SDK after the user picks an account
// ============================================================
window.handleGoogleCredential = function (response) {
    // Decode the JWT payload Google sends us
    const payload = JSON.parse(atob(response.credential.split('.')[1]));
    const email = payload.email || '';
    const name = payload.name || payload.given_name || email.split('@')[0];
    const picture = payload.picture || null;

    // Store into localStorage so sign-in next time remembers
    localStorage.setItem('haze_username_' + email, name);
    if (picture) localStorage.setItem('haze_avatar_' + email, picture);

    // Fire the app-level sign-in handler
    window._hazeGoogleSignIn({ email, name, picture });
};

document.addEventListener('DOMContentLoaded', () => {
    // --- DOM Elements ---

    // Sidebar & Mobile
    const sidebar = document.getElementById('sidebar');
    const sidebarOverlay = document.getElementById('sidebarOverlay');
    const openSidebarBtn = document.getElementById('openSidebarBtn');
    const closeSidebarBtn = document.getElementById('closeSidebarBtn');

    // Views
    const chatView = document.getElementById('chatView');
    const settingsView = document.getElementById('settingsView');
    const aboutView = document.getElementById('aboutView');
    const signInView = document.getElementById('signInView');
    const signUpView = document.getElementById('signUpView');
    const profileSetupView = document.getElementById('profileSetupView');
    const userProfileView = document.getElementById('userProfileView');
    const views = [chatView, settingsView, aboutView, signInView, signUpView, profileSetupView, userProfileView];

    // Navigation Buttons
    const newChatBtn = document.getElementById('newChatBtn');
    const openSettingsBtn = document.getElementById('openSettingsBtn');
    const aboutPageBtn = document.getElementById('aboutPageBtn');
    const accountBtn = document.getElementById('accountBtn');
    const accountLabel = document.getElementById('accountLabel');
    const backBtns = document.querySelectorAll('.back-btn');

    // Settings
    const darkModeBtn = document.getElementById('darkModeBtn');
    const lightModeBtn = document.getElementById('lightModeBtn');

    // Chat Area & Hero
    const heroSection = document.getElementById('heroSection');
    const typewriterTextEl = document.getElementById('typewriterText');
    const chatArea = document.getElementById('chatArea');
    const chatInput = document.getElementById('chatInput');
    const sendBtn = document.getElementById('sendBtn');

    // Dropdowns
    const modelSelectorBtn = document.getElementById('modelSelectorBtn');
    const modelDropdown = document.getElementById('modelDropdown');
    const currentModelSpan = document.getElementById('currentModel');
    const dropdownItems = document.querySelectorAll('.dropdown-item');

    const uploadMenuBtn = document.getElementById('uploadMenuBtn');
    const uploadMenu = document.getElementById('uploadMenu');
    const fileInputDoc = document.getElementById('fileInputDoc');
    const fileInputImg = document.getElementById('fileInputImg');
    const filePreviewStrip = document.getElementById('filePreviewStrip');
    const uploadDocBtn = document.getElementById('uploadDocBtn');
    const uploadImgBtn = document.getElementById('uploadImgBtn');

    // State
    let currentModel = 'gpt'; // default
    // Each entry: { name, mimeType, dataUrl, kind: 'image'|'doc' }
    let pendingAttachments = [];

    // Generation control
    let isGenerating = false;   // true while fetch OR typewriter is running
    let typingCancelled = false; // set to true to stop typewriter mid-stream

    function setSendBtnState(state) {
        const sendIcon = sendBtn.querySelector('i');
        if (state === 'generating') {
            sendIcon.className = 'bi bi-stop-fill';
            sendBtn.classList.add('send-stop-mode');
            sendBtn.title = 'Stop generation';
            sendBtn.disabled = false;
            sendBtn.style.opacity = '1';
        } else {
            sendIcon.className = 'bi bi-send-fill';
            sendBtn.classList.remove('send-stop-mode');
            sendBtn.title = 'Send Message';
            sendBtn.disabled = false;
            sendBtn.style.opacity = '1';
        }
    }

    // Mic button
    const micBtn = document.getElementById('micBtn');
    const micIcon = micBtn.querySelector('i');

    // ==========================================================
    // Typewriter Effect
    // ==========================================================
    const phrases = [
        "Welcome to Haze!",
        "Feeling creative?",
        "Lets, build something!"
    ];
    let phraseIndex = 0;
    let charIndex = 0;
    let isDeleting = false;
    let typingSpeed = 100;

    function typeWriter() {
        const currentPhrase = phrases[phraseIndex];

        if (isDeleting) {
            typewriterTextEl.textContent = currentPhrase.substring(0, charIndex - 1);
            charIndex--;
            typingSpeed = 50;
        } else {
            typewriterTextEl.textContent = currentPhrase.substring(0, charIndex + 1);
            charIndex++;
            typingSpeed = 100;
        }

        if (!isDeleting && charIndex === currentPhrase.length) {
            isDeleting = true;
            typingSpeed = 2000;
        } else if (isDeleting && charIndex === 0) {
            isDeleting = false;
            phraseIndex = (phraseIndex + 1) % phrases.length;
            typingSpeed = 500;
        }

        setTimeout(typeWriter, typingSpeed);
    }

    typeWriter();

    // ==========================================================
    // View Management
    // ==========================================================
    function switchView(targetViewId) {
        views.forEach(view => {
            if (view.id === targetViewId) {
                view.classList.add('active-view');
                view.classList.remove('hidden-view');
            } else {
                view.classList.remove('active-view');
                view.classList.add('hidden-view');
            }
        });
        closeSidebar();
    }

    newChatBtn.addEventListener('click', () => {
        chatArea.innerHTML = '';
        chatArea.style.display = 'none';
        heroSection.style.display = 'flex';
        chatInput.value = '';
        pendingAttachments = [];
        renderPreviewStrip();
        clearConversationHistory(); // clears currentSessionId
        renderSidebarTiles();
        switchView('chatView');
    });

    // ==========================================================
    // Sidebar Chat History
    // ==========================================================
    const chatHistoryContainer = document.getElementById('chatHistoryContainer');

    window.addEventListener('sessionsUpdated', renderSidebarTiles);

    function renderSidebarTiles() {
        if (!chatHistoryContainer) return;
        chatHistoryContainer.innerHTML = '';
        if (typeof chatSessions === 'undefined') return;

        chatSessions.forEach(session => {
            const tile = document.createElement('div');
            tile.className = 'chat-tile' + (currentSessionId === session.id ? ' active-tile' : '');

            const titleSpan = document.createElement('span');
            titleSpan.textContent = session.title;
            titleSpan.className = 'tile-title';

            const delBtn = document.createElement('button');
            delBtn.className = 'delete-chat-btn icon-btn';
            delBtn.innerHTML = '<i class="bi bi-trash"></i>';
            delBtn.title = "Delete Chat";
            delBtn.onclick = (e) => {
                e.stopPropagation();
                if (confirm('Delete this chat permanently?')) {
                    deleteSession(session.id);
                    if (currentSessionId === null) {
                        newChatBtn.click();
                    }
                }
            };

            tile.onclick = () => {
                loadChatSession(session.id);
            };

            tile.appendChild(titleSpan);
            tile.appendChild(delBtn);
            chatHistoryContainer.appendChild(tile);
        });
    }

    function loadChatSession(id) {
        currentSessionId = id;
        renderSidebarTiles();
        closeSidebar();

        const session = getSession(id);
        chatArea.innerHTML = '';
        if (!session || session.uiMessages.length === 0) {
            chatArea.style.display = 'none';
            heroSection.style.display = 'flex';
        } else {
            heroSection.style.display = 'none';
            chatArea.style.display = 'flex';

            session.uiMessages.forEach(msg => {
                if (msg.type === 'user') {
                    addMessageToUI(msg.content, 'user', msg.attachments || []);
                } else if (msg.type === 'assistant-text') {
                    addInstantAssistantMessageToUI(msg.content, msg.modelKey);
                } else if (msg.type === 'assistant-image') {
                    addInstantImageToUI(msg);
                }
            });
            chatArea.scrollTop = chatArea.scrollHeight;
        }
        switchView('chatView');
    }

    // Initialize sidebar
    renderSidebarTiles();


    openSettingsBtn.addEventListener('click', () => switchView('settingsView'));
    aboutPageBtn.addEventListener('click', () => switchView('aboutView'));

    // Account login simulation
    let currentUserEmail = null;
    let currentUserName = null;
    let currentUserAvatar = null;   // URL/dataURL of profile picture
    let isGoogleUser = false;  // true when signed-in via Google

    // Helper — update every place the user's identity is shown
    function applySignIn(email, name, avatar) {
        currentUserEmail = email;
        currentUserName = name;
        currentUserAvatar = avatar || null;
        accountLabel.textContent = name;
        accountBtn.querySelector('i').className = 'bi bi-person-check-fill';
    }

    function applySignOut() {
        currentUserEmail = null;
        currentUserName = null;
        currentUserAvatar = null;
        isGoogleUser = false;
        accountLabel.textContent = 'Sign in';
        accountBtn.querySelector('i').className = 'bi bi-person-circle';
    }

    // Expose handler so the global Google callback can reach it
    window._hazeGoogleSignIn = function ({ email, name, picture }) {
        isGoogleUser = true;
        applySignIn(email, name, picture);
        switchView('chatView');
    };

    accountBtn.addEventListener('click', () => {
        if (currentUserEmail) {
            const avatar = document.getElementById('profileAvatar');
            if (avatar) avatar.src = currentUserAvatar || 'haze.png';

            document.getElementById('profileEditName').value = currentUserName || '';
            document.getElementById('profileEditEmail').value = currentUserEmail || '';

            // Password field: different label for Google users
            const pwdLabel = document.getElementById('passwordFieldLabel');
            const pwdInput = document.getElementById('profilePasswordDisplay');
            if (isGoogleUser) {
                pwdLabel.innerHTML = `Password <span class="google-badge"><img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" width="11" height="11"> Signed in with Google</span>`;
                pwdInput.value = '••••••••';
            } else {
                pwdLabel.textContent = 'Password';
                pwdInput.value = '••••••••';
            }

            switchView('userProfileView');
        } else {
            switchView('signInView');
        }
    });

    const signInForm = document.getElementById('signInForm');
    const signUpForm = document.getElementById('signUpForm');
    const profileSetupForm = document.getElementById('profileSetupForm');
    const userProfileForm = document.getElementById('userProfileForm');
    const googleSignInBtn = document.getElementById('googleSignInBtn');

    // Google button click — use Identity Services (OpenID Connect) flow
    // This is the flow that triggers handleGoogleCredential with a JWT credential
    let gisInitialized = false;

    function initGIS() {
        if (gisInitialized || typeof google === 'undefined' || !google.accounts) return;
        const clientId = document.getElementById('g_id_onload').getAttribute('data-client_id');
        if (!clientId || clientId === 'YOUR_GOOGLE_CLIENT_ID') {
            console.warn('HAZE: Google Client ID not set.');
            return;
        }
        google.accounts.id.initialize({
            client_id: clientId,
            callback: window.handleGoogleCredential,
            ux_mode: 'popup',
            auto_select: false,
            cancel_on_tap_outside: true
        });
        gisInitialized = true;
    }

    googleSignInBtn.addEventListener('click', () => {
        if (typeof google === 'undefined' || !google.accounts) {
            alert('Google services not loaded. Please check your internet connection and try again.');
            return;
        }
        initGIS();
        
        // We render a real sign-in button in a hidden container and click it programmatically
        // because Google Identity Services requires clicking their rendered button to open the popup.
        const tempDiv = document.getElementById('googleBtnContainer');
        if (tempDiv) {
            tempDiv.innerHTML = '';
            google.accounts.id.renderButton(tempDiv, {
                type: 'standard', theme: 'filled_blue', size: 'large', text: 'sign_in_with'
            });
            const googleBtn = tempDiv.querySelector('[role="button"]');
            if (googleBtn) {
                googleBtn.click();
            } else {
                console.error("HAZE: Could not find rendered Google button to click.");
            }
        }
    });

    document.getElementById('linkToSignUp').addEventListener('click', (e) => {
        e.preventDefault();
        switchView('signUpView');
    });

    document.getElementById('linkToSignIn').addEventListener('click', (e) => {
        e.preventDefault();
        switchView('signInView');
    });

    signInForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const email = document.getElementById('signInEmail').value;
        if (email) {
            isGoogleUser = false;
            const savedName = localStorage.getItem('haze_username_' + email);
            const savedAvatar = localStorage.getItem('haze_avatar_' + email);
            applySignIn(email, savedName || email.split('@')[0], savedAvatar || null);
            switchView('chatView');
            signInForm.reset();
        }
    });

    signUpForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const email = document.getElementById('signUpEmail').value;
        const pwd = document.getElementById('signUpPassword').value;
        const confirmPwd = document.getElementById('signUpConfirmPassword').value;

        if (pwd !== confirmPwd) {
            alert("Passwords do not match!");
            return;
        }

        if (email) {
            currentUserEmail = email;
            switchView('profileSetupView');
            signUpForm.reset();
        }
    });

    profileSetupForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = document.getElementById('profileName').value;
        if (name && currentUserEmail) {
            const avatar = currentUserAvatar || null;
            localStorage.setItem('haze_username_' + currentUserEmail, name);
            applySignIn(currentUserEmail, name, avatar);
            switchView('chatView');
            profileSetupForm.reset();
        }
    });

    userProfileForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = document.getElementById('profileEditName').value;
        if (name && currentUserEmail) {
            localStorage.setItem('haze_username_' + currentUserEmail, name);
            currentUserName = name;
            accountLabel.textContent = name;

            // Flash a subtle saved confirmation on the button
            const btn = userProfileForm.querySelector('.auth-btn');
            const orig = btn.textContent;
            btn.textContent = '✓ Saved!';
            setTimeout(() => { btn.textContent = orig; }, 2000);
        }
    });

    document.getElementById('profileSignOutBtn').addEventListener('click', () => {
        applySignOut();
        switchView('chatView');
    });

    document.getElementById('profileDeleteBtn').addEventListener('click', () => {
        if (confirm('Are you sure you want to delete your account? This action cannot be undone.')) {
            if (currentUserEmail) {
                localStorage.removeItem('haze_username_' + currentUserEmail);
                localStorage.removeItem('haze_avatar_' + currentUserEmail);
            }
            applySignOut();
            switchView('chatView');
        }
    });

    backBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const target = e.currentTarget.getAttribute('data-target');
            switchView(target);
        });
    });

    // ==========================================================
    // Sidebar Toggle (Mobile)
    // ==========================================================
    function openSidebar() {
        sidebar.classList.add('open');
        sidebarOverlay.classList.add('show');
    }

    function closeSidebar() {
        sidebar.classList.remove('open');
        sidebarOverlay.classList.remove('show');
    }

    openSidebarBtn.addEventListener('click', openSidebar);
    closeSidebarBtn.addEventListener('click', closeSidebar);
    sidebarOverlay.addEventListener('click', closeSidebar);

    // ==========================================================
    // Theme Management
    // ==========================================================
    darkModeBtn.addEventListener('click', () => {
        document.body.classList.remove('light-mode');
        document.body.classList.add('dark-mode');
    });

    lightModeBtn.addEventListener('click', () => {
        document.body.classList.remove('dark-mode');
        document.body.classList.add('light-mode');
    });

    // ==========================================================
    // Model Selector — linked to api.js MODEL_CONFIG
    // ==========================================================
    modelSelectorBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        modelDropdown.classList.toggle('show');
        uploadMenu.classList.remove('show');
    });

    dropdownItems.forEach(item => {
        item.addEventListener('click', (e) => {
            const selectedKey = e.target.getAttribute('data-value');
            currentModel = selectedKey;
            currentModelSpan.textContent = e.target.textContent;
            // Update the selector button colour hint per model
            updateModelIndicator(selectedKey);
            modelDropdown.classList.remove('show');
        });
    });

    // Highlight model button based on active model
    function updateModelIndicator(modelKey) {
        const colors = {
            gpt: '#10b981', // green  — natural conversation
            gemini: '#8b5cf6', // purple — creative / image
            claude: '#f59e0b', // amber  — code expert
        };
        modelSelectorBtn.style.color = colors[modelKey] || 'var(--text-secondary)';
    }

    // Set initial indicator
    updateModelIndicator(currentModel);

    // ==========================================================
    // Upload Menu + File Inputs
    // ==========================================================
    uploadMenuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        uploadMenu.classList.toggle('show');
        modelDropdown.classList.remove('show');
    });

    document.addEventListener('click', () => {
        modelDropdown.classList.remove('show');
        uploadMenu.classList.remove('show');
    });

    // Trigger hidden file inputs from menu buttons
    uploadImgBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        uploadMenu.classList.remove('show');
        fileInputImg.value = ''; // reset so same file can re-trigger
        fileInputImg.click();
    });

    uploadDocBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        uploadMenu.classList.remove('show');
        fileInputDoc.value = '';
        fileInputDoc.click();
    });

    // When image files are chosen
    fileInputImg.addEventListener('change', () => {
        handleFileSelection(fileInputImg.files, 'image');
    });

    // When document files are chosen
    fileInputDoc.addEventListener('change', () => {
        handleFileSelection(fileInputDoc.files, 'doc');
    });

    /**
     * Reads selected files into base64 and adds them to pendingAttachments.
     * @param {FileList} files
     * @param {'image'|'doc'} kind
     */
    function handleFileSelection(files, kind) {
        if (!files || files.length === 0) return;
        Array.from(files).forEach(file => {
            const reader = new FileReader();
            reader.onload = (e) => {
                // Guard against duplicates by name
                if (pendingAttachments.find(a => a.name === file.name)) return;
                pendingAttachments.push({
                    name: file.name,
                    mimeType: file.type,
                    dataUrl: e.target.result,
                    kind,
                });
                renderPreviewStrip();
            };
            reader.readAsDataURL(file);
        });
    }

    /**
     * Re-draws the file preview strip from pendingAttachments.
     */
    function renderPreviewStrip() {
        filePreviewStrip.innerHTML = '';
        pendingAttachments.forEach((att, idx) => {
            const chip = document.createElement('div');
            chip.className = 'attach-chip';

            if (att.kind === 'image') {
                const thumb = document.createElement('img');
                thumb.src = att.dataUrl;
                thumb.alt = att.name;
                chip.appendChild(thumb);
            } else {
                const icon = document.createElement('i');
                icon.className = 'bi bi-file-earmark-text chip-icon';
                chip.appendChild(icon);
            }

            const nameEl = document.createElement('span');
            nameEl.className = 'chip-name';
            nameEl.textContent = att.name;
            chip.appendChild(nameEl);

            const removeBtn = document.createElement('button');
            removeBtn.className = 'chip-remove';
            removeBtn.innerHTML = '<i class="bi bi-x"></i>';
            removeBtn.title = 'Remove';
            removeBtn.onclick = () => {
                pendingAttachments.splice(idx, 1);
                renderPreviewStrip();
            };
            chip.appendChild(removeBtn);

            filePreviewStrip.appendChild(chip);
        });
    }

    // ==========================================================
    // Chat Input — auto-resize + Enter to send
    // ==========================================================
    chatInput.addEventListener('input', function () {
        this.style.height = 'auto';
        this.style.height = this.scrollHeight + 'px';
        if (this.value === '') this.style.height = 'auto';
    });

    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    sendBtn.addEventListener('click', () => {
        if (isGenerating) {
            // Stop button clicked — cancel typewriter and revert icon
            typingCancelled = true;
            isGenerating = false;
            setSendBtnState('idle');
        } else {
            sendMessage();
        }
    });

    // ==========================================================
    // Voice Input — Web Speech API
    // ==========================================================
    let recognition = null;
    let isRecording = false;
    let silenceTimer = null;

    // Detect if the device is touch/mobile
    const isMobileDevice = () => ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

    function setupVoiceInput() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            micBtn.title = 'Voice input not supported in this browser';
            micBtn.style.opacity = '0.4';
            micBtn.style.cursor = 'not-allowed';
            return;
        }

        function buildRecognition() {
            const rec = new SpeechRecognition();
            rec.lang = 'en-US';
            rec.interimResults = true;
            
            // Mobile (Android Chrome) has a 10-year-old bug with continuous=true 
            // where it duplicates text. It also fails to detect silence properly.
            // Using continuous=false on mobile lets the native OS handle silence 
            // detection and stops naturally without bugs!
            rec.continuous = !isMobileDevice();

            rec.onresult = (e) => {
                let finalTranscript = '';
                let interimTranscript = '';

                // Read results starting from the newest index
                for (let i = e.resultIndex; i < e.results.length; i++) {
                    const transcriptPiece = e.results[i][0].transcript;
                    if (e.results[i].isFinal) {
                        finalTranscript += transcriptPiece + ' ';
                    } else {
                        interimTranscript += transcriptPiece;
                    }
                }

                const previousText = chatInput.dataset.initialText ? chatInput.dataset.initialText + ' ' : '';
                
                // If final, append it to our "initial" cache so it's locked in
                if (finalTranscript) {
                    chatInput.dataset.initialText = (previousText + finalTranscript).trim();
                }

                // Show locked-in text + current interim
                const newDisplay = (chatInput.dataset.initialText + ' ' + interimTranscript).trim();
                chatInput.value = newDisplay;
                chatInput.style.height = 'auto';
                chatInput.style.height = chatInput.scrollHeight + 'px';

                // Only on desktop (continuous mode) do we need a custom silence timer
                if (rec.continuous && newDisplay.length > 0) {
                    clearTimeout(silenceTimer);
                    silenceTimer = setTimeout(() => {
                        stopRecording();
                        sendMessage();
                    }, 3000);
                }
            };

            rec.onerror = (e) => {
                console.warn('Speech recognition error:', e.error);
                if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
                    micBtn.title = 'Microphone access denied';
                    micBtn.style.opacity = '0.4';
                    micBtn.style.cursor = 'not-allowed';
                    stopRecordingUI();
                    return;
                }
                // Stop on actual errors so it doesn't loop broken state
                if (e.error !== 'no-speech') {
                    stopRecordingUI();
                }
            };

            rec.onend = () => {
                // If it ends naturally
                if (isRecording) {
                    stopRecordingUI();
                    
                    // On mobile (non-continuous), the OS stops recognition automatically 
                    // when the user pauses. We can use this as our trigger to send!
                    if (!rec.continuous && chatInput.value.trim().length > 0) {
                        sendMessage();
                    }
                }
            };

            return rec;
        }

        recognition = buildRecognition();
        window._buildRecognition = buildRecognition; // expose if needed
    }

    function stopRecordingUI() {
        if (!isRecording) return;
        isRecording = false;
        clearTimeout(silenceTimer);
        silenceTimer = null;
        micBtn.classList.remove('mic-recording');
        micIcon.className = 'bi bi-mic';
        micBtn.title = 'Voice Input';
        chatInput.placeholder = 'Message HAZE...';
        delete chatInput.dataset.voiceFinal;
    }

    function startRecording() {
        if (!recognition) return;
        isRecording = true;
        
        // Save whatever text was already in the input box before recording started
        chatInput.dataset.initialText = chatInput.value.trim();
        
        micIcon.className = 'bi bi-stop-circle-fill';
        micBtn.classList.add('mic-recording');
        micBtn.title = 'Tap to stop recording';
        
        // We do NOT clear chatInput.value here anymore, because we want the user to see 
        // their existing text plus the new voice input
        if (!chatInput.value) {
            chatInput.placeholder = 'Listening...';
        }
        
        try {
            recognition.start();
        } catch (err) {
            // If already started or fails, rebuild and start
            recognition = window._buildRecognition();
            try { recognition.start(); } catch (e) { stopRecordingUI(); }
        }
    }

    function stopRecording() {
        if (!isRecording || !recognition) return;
        stopRecordingUI();
        try { recognition.stop(); } catch (_) { }
    }

    micBtn.addEventListener('click', () => {
        if (isRecording) {
            stopRecording();
        } else {
            startRecording();
        }
    });

    setupVoiceInput();


    async function sendMessage() {
        const text = chatInput.value.trim();
        // Allow sending if there's text OR pending attachments
        if (!text && pendingAttachments.length === 0) return;

        // Snapshot attachments and clear pending state
        const attachmentsSnapshot = [...pendingAttachments];
        pendingAttachments = [];
        renderPreviewStrip();

        if (!currentSessionId) {
            const words = (text || attachmentsSnapshot[0]?.name || 'Upload').split(/\s+/);
            const title = words.slice(0, 4).join(' ') + (words.length > 4 ? '...' : '');
            createSession(title);
            renderSidebarTiles();
        }

        // ⚠️ Capture session ID NOW (before any await) so that even if the user
        // switches chats or clicks New Chat while the API is in flight, the response
        // always gets saved back to the correct original session.
        const sessionId = currentSessionId;

        // Reveal chat area, hide hero
        heroSection.style.display = 'none';
        chatArea.style.display = 'flex';

        // Render user bubble (with any attachments shown above it)
        addMessageToUI(text, 'user', attachmentsSnapshot);
        addUiMessage({ type: 'user', content: text, attachments: attachmentsSnapshot }, sessionId);

        chatInput.value = '';
        chatInput.style.height = 'auto';

        // Render loading indicator
        const loadingId = 'loading-' + Date.now();
        addLoadingBubble(loadingId, currentModel === 'gemini');

        // Switch send button to STOP mode
        typingCancelled = false;
        isGenerating = true;
        setSendBtnState('generating');

        try {
            const result = await sendToOpenRouter(text, currentModel, attachmentsSnapshot);

            const loadingEl = document.getElementById(loadingId);
            if (loadingEl) loadingEl.remove();

            const isStillOnSameChat = (currentSessionId === sessionId);

            if (result.type === 'image') {
                if (isStillOnSameChat) addImageToUI(result);
                addUiMessage({ type: 'assistant-image', ...result, modelKey: currentModel }, sessionId);
                // Images have no typewriter — revert immediately
                isGenerating = false;
                setSendBtnState('idle');
            } else {
                addUiMessage({ type: 'assistant-text', content: result.content, modelKey: currentModel }, sessionId);
                if (isStillOnSameChat) {
                    // Typewriter runs async; it calls onDone when finished or cancelled
                    addAssistantMessageWithTypewriter(result.content, () => {
                        isGenerating = false;
                        setSendBtnState('idle');
                    });
                } else {
                    // User navigated away — still revert button
                    isGenerating = false;
                    setSendBtnState('idle');
                }
            }

        } catch (error) {
            console.error('HAZE API error:', error);
            const loadingEl = document.getElementById(loadingId);
            if (loadingEl) loadingEl.remove();
            if (currentSessionId === sessionId) addErrorBubble(error.message);
            isGenerating = false;
            setSendBtnState('idle');
        }
    }

    // ==========================================================
    // UI Helpers
    // ==========================================================

    /**
     * Renders a user chat bubble instantly, with optional attachments shown above.
     * @param {string} text
     * @param {string} sender
     * @param {Array} attachments  — array of { name, mimeType, dataUrl, kind }
     */
    function addMessageToUI(text, sender, attachments = []) {
        const wrapper = document.createElement('div');
        wrapper.classList.add('message-wrapper', `wrapper-${sender}`);

        // Render attachment previews above the text bubble
        if (attachments && attachments.length > 0) {
            const attRow = document.createElement('div');
            attRow.className = 'message-attachments';
            attachments.forEach(att => {
                if (att.kind === 'image') {
                    const img = document.createElement('img');
                    img.className = 'msg-attach-img';
                    img.src = att.dataUrl;
                    img.alt = att.name;
                    img.title = att.name;
                    attRow.appendChild(img);
                } else {
                    const fileEl = document.createElement('div');
                    fileEl.className = 'msg-attach-file';
                    fileEl.innerHTML = `<i class="bi bi-file-earmark-text"></i> ${att.name}`;
                    attRow.appendChild(fileEl);
                }
            });
            wrapper.appendChild(attRow);
        }

        // Text bubble (only if there's text)
        if (text) {
            const bubble = document.createElement('div');
            bubble.classList.add('message', `message-${sender}`);
            bubble.textContent = text;
            wrapper.appendChild(bubble);
        }

        chatArea.appendChild(wrapper);
        chatArea.scrollTop = chatArea.scrollHeight;
    }

    /**
     * Renders an assistant text message instantly (used for loading history).
     */
    function addInstantAssistantMessageToUI(rawText, modelKey) {
        const wrapper = document.createElement('div');
        wrapper.classList.add('message-wrapper', 'wrapper-assistant');

        const tag = document.createElement('div');
        tag.className = 'model-tag';
        tag.textContent = getModelPersonaTag(modelKey || currentModel);
        wrapper.appendChild(tag);

        const bubble = document.createElement('div');
        bubble.classList.add('message', 'message-assistant');

        // formatAssistantMessage handles code highlighting
        bubble.innerHTML = formatAssistantMessage(rawText);

        // Highlight code blocks inside the innerHTML using hljs
        if (window.hljs) {
            bubble.querySelectorAll('pre code').forEach((block) => {
                window.hljs.highlightElement(block);
            });
        }

        wrapper.appendChild(bubble);
        wrapper.appendChild(createActionBar(rawText));
        chatArea.appendChild(wrapper);
    }


    /**
     * Renders an assistant message with a smooth typewriter animation.
     * Parses code blocks on the fly so the terminal UI appears before
     * the code starts typing inside of it.
     */
    function addAssistantMessageWithTypewriter(rawText, onDone) {
        const wrapper = document.createElement('div');
        wrapper.classList.add('message-wrapper', 'wrapper-assistant');

        // Model tag
        const tag = document.createElement('div');
        tag.className = 'model-tag';
        tag.textContent = getModelPersonaTag(currentModel);
        wrapper.appendChild(tag);

        // Bubble for live typing
        const bubble = document.createElement('div');
        bubble.classList.add('message', 'message-assistant');
        wrapper.appendChild(bubble);

        chatArea.appendChild(wrapper);
        chatArea.scrollTop = chatArea.scrollHeight;

        // Parse into segments (Text vs Code)
        const segments = [];
        const regex = /```(\w*)\n?([\s\S]*?)```/g;
        let lastIndex = 0;
        let match;
        while ((match = regex.exec(rawText)) !== null) {
            if (match.index > lastIndex) {
                segments.push({ type: 'text', content: rawText.substring(lastIndex, match.index) });
            }
            segments.push({ type: 'code', lang: match[1], content: match[2] });
            lastIndex = regex.lastIndex;
        }
        if (lastIndex < rawText.length) {
            segments.push({ type: 'text', content: rawText.substring(lastIndex) });
        }

        let segmentIndex = 0;
        const totalChars = rawText.length;
        const msPerWord = totalChars > 800 ? 5 : totalChars > 300 ? 12 : 22;

        // Called when typing finishes (naturally or via stop button)
        function finishTyping() {
            wrapper.querySelectorAll('.typing-active').forEach(el => el.classList.remove('typing-active'));
            if (!wrapper.querySelector('.message-actions')) {
                wrapper.appendChild(createActionBar(rawText));
                chatArea.scrollTop = chatArea.scrollHeight;
            }
            if (onDone) onDone();
        }

        function typeSegment() {
            // Check cancellation at the start of every segment
            if (typingCancelled) { finishTyping(); return; }

            if (segmentIndex >= segments.length) {
                finishTyping();
                return;
            }

            const seg = segments[segmentIndex];

            if (seg.type === 'text') {
                if (!seg.content.trim()) {
                    segmentIndex++;
                    typeSegment();
                    return;
                }
                const span = document.createElement('span');
                span.classList.add('typing-active');
                bubble.appendChild(span);

                const words = seg.content.split(/(\s+)/);
                let wIdx = 0;
                let displayed = '';

                function typeTextWord() {
                    // Check cancellation before every word
                    if (typingCancelled) { finishTyping(); return; }

                    if (wIdx < words.length) {
                        displayed += words[wIdx];
                        span.textContent = displayed;
                        wIdx++;
                        chatArea.scrollTop = chatArea.scrollHeight;
                        setTimeout(typeTextWord, msPerWord);
                    } else {
                        span.classList.remove('typing-active');
                        const tempDiv = document.createElement('div');
                        tempDiv.innerHTML = formatAssistantMessage(seg.content.trim());
                        while (tempDiv.firstChild) {
                            bubble.insertBefore(tempDiv.firstChild, span);
                        }
                        span.remove();
                        segmentIndex++;
                        typeSegment();
                    }
                }
                typeTextWord();

            } else if (seg.type === 'code') {
                const langLabel = seg.lang ? seg.lang : 'code';
                const codeUI = document.createElement('div');
                codeUI.innerHTML = `
<div class="code-wrapper">
    <div class="code-header">
        <span class="code-lang">${langLabel}</span>
        <button class="copy-code-btn" onclick="copyCode(this)"><i class="bi bi-clipboard"></i> Copy code</button>
    </div>
    <div class="code-block">
        <pre><code class="code-content typing-active"></code></pre>
    </div>
</div>`.trim();
                const wrapperEl = codeUI.firstElementChild;
                bubble.appendChild(wrapperEl);

                const codeContentEl = wrapperEl.querySelector('.code-content');
                const codeTokens = seg.content.split(/([ \n\t]+)/);
                let tIdx = 0;
                let displayed = '';
                const codeMsPerWord = Math.max(1, msPerWord - 5);

                function typeCodeWord() {
                    // Check cancellation before every token
                    if (typingCancelled) { finishTyping(); return; }

                    if (tIdx < codeTokens.length) {
                        displayed += codeTokens[tIdx];
                        codeContentEl.textContent = displayed;
                        tIdx++;
                        chatArea.scrollTop = chatArea.scrollHeight;
                        setTimeout(typeCodeWord, codeMsPerWord);
                    } else {
                        codeContentEl.classList.remove('typing-active');
                        if (window.hljs) {
                            if (seg.lang) codeContentEl.className = `code-content language-${seg.lang}`;
                            window.hljs.highlightElement(codeContentEl);
                        }
                        segmentIndex++;
                        typeSegment();
                    }
                }
                typeCodeWord();
            }
        }

        typeSegment();
    }

    /**
     * Renders animated loading dots while waiting for a response.
     * isImageMode shows a special label for image generation.
     */
    function addLoadingBubble(id, isImageMode = false) {
        const wrapper = document.createElement('div');
        wrapper.classList.add('message-wrapper', 'wrapper-assistant');
        wrapper.id = id;

        const tag = document.createElement('div');
        tag.className = 'model-tag';
        tag.textContent = isImageMode
            ? '🎨 Gemini · Generating your image…'
            : getModelPersonaTag(currentModel);
        wrapper.appendChild(tag);

        const bubble = document.createElement('div');
        bubble.classList.add('message', 'message-assistant', 'loading-bubble');
        bubble.innerHTML = isImageMode
            ? `<span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="loading-label">Painting…</span>`
            : `<span class="dot"></span><span class="dot"></span><span class="dot"></span>`;

        wrapper.appendChild(bubble);
        chatArea.appendChild(wrapper);
        chatArea.scrollTop = chatArea.scrollHeight;
    }

    /**
     * Renders a generated image in a square card with gradient border
     * and a download button.
     */
    function addImageToUI(result) {
        const wrapper = document.createElement('div');
        wrapper.classList.add('message-wrapper', 'wrapper-assistant');

        const tag = document.createElement('div');
        tag.className = 'model-tag';
        tag.textContent = '🎨 Gemini · Image Creator';
        wrapper.appendChild(tag);

        const card = document.createElement('div');
        card.className = 'image-card';

        // Loading shimmer shown until image loads
        const shimmer = document.createElement('div');
        shimmer.className = 'image-shimmer';
        shimmer.innerHTML = `<span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="loading-label">Loading image…</span>`;
        card.appendChild(shimmer);

        // The actual image
        const img = document.createElement('img');
        img.className = 'generated-image';
        img.alt = result.userRequest;
        img.style.display = 'none';
        img.crossOrigin = 'anonymous'; // needed for canvas-based download

        img.onload = () => {
            shimmer.style.display = 'none';
            img.style.display = 'block';
            dlBtn.style.display = 'flex'; // reveal download button
            chatArea.scrollTop = chatArea.scrollHeight;
        };

        img.onerror = () => {
            shimmer.innerHTML = `<span style="color:#f87171;font-size:0.85rem">⚠️ Image failed to load. Try rephrasing your request.</span>`;
        };

        img.src = result.imageUrl;
        card.appendChild(img);

        // Footer row: caption + download button
        const footer = document.createElement('div');
        footer.className = 'image-footer';

        const caption = document.createElement('div');
        caption.className = 'image-caption';
        caption.textContent = `📝 ${result.userRequest}`;
        footer.appendChild(caption);

        // Download button
        const dlBtn = document.createElement('button');
        dlBtn.className = 'image-download-btn';
        dlBtn.title = 'Download image';
        dlBtn.style.display = 'none'; // hidden until image is loaded
        dlBtn.innerHTML = `<i class="bi bi-download"></i>`;

        dlBtn.addEventListener('click', async () => {
            dlBtn.innerHTML = `<i class="bi bi-hourglass-split"></i>`;
            dlBtn.disabled = true;

            try {
                // Fetch as blob to force a real file download (not browser open)
                const response = await fetch(result.imageUrl);
                const blob = await response.blob();
                const blobUrl = URL.createObjectURL(blob);

                const link = document.createElement('a');
                const safeFilename = result.userRequest
                    .replace(/[^a-z0-9\s]/gi, '')
                    .trim()
                    .replace(/\s+/g, '_')
                    .substring(0, 40);
                link.download = `HAZE_${safeFilename || 'image'}.png`;
                link.href = blobUrl;
                link.click();

                URL.revokeObjectURL(blobUrl);
                dlBtn.innerHTML = `<i class="bi bi-check-lg"></i>`;
                setTimeout(() => {
                    dlBtn.innerHTML = `<i class="bi bi-download"></i>`;
                    dlBtn.disabled = false;
                }, 2000);

            } catch (err) {
                console.error('Download failed:', err);
                dlBtn.innerHTML = `<i class="bi bi-download"></i>`;
                dlBtn.disabled = false;
            }
        });

        footer.appendChild(dlBtn);
        card.appendChild(footer);

        wrapper.appendChild(card);
        chatArea.appendChild(wrapper);
        chatArea.scrollTop = chatArea.scrollHeight;
    }

    /**
     * Renders an already generated image from history instantly.
     */
    function addInstantImageToUI(result) {
        const wrapper = document.createElement('div');
        wrapper.classList.add('message-wrapper', 'wrapper-assistant');

        const tag = document.createElement('div');
        tag.className = 'model-tag';
        tag.textContent = getModelPersonaTag(result.modelKey || currentModel);
        wrapper.appendChild(tag);

        const card = document.createElement('div');
        card.className = 'image-card';

        const img = document.createElement('img');
        img.className = 'generated-image';
        img.alt = result.userRequest;
        img.crossOrigin = 'anonymous';
        img.src = result.imageUrl;
        card.appendChild(img);

        const footer = document.createElement('div');
        footer.className = 'image-footer';

        const caption = document.createElement('div');
        caption.className = 'image-caption';
        caption.textContent = `📝 ${result.userRequest}`;
        footer.appendChild(caption);

        const dlBtn = document.createElement('button');
        dlBtn.className = 'image-download-btn';
        dlBtn.title = 'Download image';
        dlBtn.innerHTML = `<i class="bi bi-download"></i>`;

        dlBtn.addEventListener('click', async () => {
            dlBtn.innerHTML = `<i class="bi bi-hourglass-split"></i>`;
            dlBtn.disabled = true;
            try {
                const response = await fetch(result.imageUrl);
                const blob = await response.blob();
                const blobUrl = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.download = `HAZE_image.png`;
                link.href = blobUrl;
                link.click();
                URL.revokeObjectURL(blobUrl);
                dlBtn.innerHTML = `<i class="bi bi-check-lg"></i>`;
                setTimeout(() => {
                    dlBtn.innerHTML = `<i class="bi bi-download"></i>`;
                    dlBtn.disabled = false;
                }, 2000);
            } catch (err) {
                console.error('Download failed:', err);
                dlBtn.innerHTML = `<i class="bi bi-download"></i>`;
                dlBtn.disabled = false;
            }
        });

        footer.appendChild(dlBtn);
        card.appendChild(footer);

        wrapper.appendChild(card);
        chatArea.appendChild(wrapper);
    }

    /**
     * Renders a styled error message bubble.
     */
    function addErrorBubble(message) {
        const wrapper = document.createElement('div');
        wrapper.classList.add('message-wrapper', 'wrapper-assistant');

        const bubble = document.createElement('div');
        bubble.classList.add('message', 'message-assistant', 'error-bubble');
        bubble.innerHTML = `<i class="bi bi-exclamation-triangle-fill"></i> ${message}`;

        wrapper.appendChild(bubble);
        chatArea.appendChild(wrapper);
        chatArea.scrollTop = chatArea.scrollHeight;
    }

    /**
     * Creates the action bar (copy / retry) for assistant text messages.
     */
    function createActionBar(rawText) {
        const actionBar = document.createElement('div');
        actionBar.className = 'message-actions';

        const copyBtn = document.createElement('button');
        copyBtn.className = 'action-btn';
        copyBtn.innerHTML = '<i class="bi bi-clipboard"></i>';
        copyBtn.title = 'Copy response';
        copyBtn.onclick = () => {
            navigator.clipboard.writeText(rawText).then(() => {
                copyBtn.innerHTML = '<i class="bi bi-check2"></i>';
                setTimeout(() => { copyBtn.innerHTML = '<i class="bi bi-clipboard"></i>'; }, 2000);
            }).catch(err => console.error('Copy failed:', err));
        };

        const retryBtn = document.createElement('button');
        retryBtn.className = 'action-btn';
        retryBtn.innerHTML = '<i class="bi bi-arrow-clockwise"></i>';
        retryBtn.title = 'Retry last message';
        retryBtn.onclick = () => {
            const session = getCurrentSession();
            if (session) {
                const userMsgs = session.uiMessages.filter(m => m.type === 'user');
                if (userMsgs.length > 0) {
                    const lastUserMsg = userMsgs[userMsgs.length - 1];
                    chatInput.value = lastUserMsg.content || '';
                    pendingAttachments = (lastUserMsg.attachments || []).map(a => ({ ...a }));
                    renderPreviewStrip();
                    sendMessage();
                }
            }
        };

        const speakBtn = document.createElement('button');
        speakBtn.className = 'action-btn';
        speakBtn.innerHTML = '<i class="bi bi-volume-up"></i>';
        speakBtn.title = 'Read aloud';

        let isSpeakingThis = false;
        speakBtn.onclick = () => {
            if (isSpeakingThis) {
                window.speechSynthesis.cancel();
                isSpeakingThis = false;
                speakBtn.innerHTML = '<i class="bi bi-volume-up"></i>';
                speakBtn.title = 'Read aloud';
            } else {
                window.speechSynthesis.cancel();
                // Strip markdown and code blocks for cleaner speech
                let cleanText = rawText.replace(/```[\s\S]*?```/g, ' [Code Block] ')
                    .replace(/[*_~`#]/g, '');

                const utterance = new SpeechSynthesisUtterance(cleanText);

                utterance.onend = () => {
                    isSpeakingThis = false;
                    speakBtn.innerHTML = '<i class="bi bi-volume-up"></i>';
                    speakBtn.title = 'Read aloud';
                };

                utterance.onerror = () => {
                    isSpeakingThis = false;
                    speakBtn.innerHTML = '<i class="bi bi-volume-up"></i>';
                    speakBtn.title = 'Read aloud';
                };

                window.speechSynthesis.speak(utterance);
                isSpeakingThis = true;
                speakBtn.innerHTML = '<i class="bi bi-stop-circle"></i>';
                speakBtn.title = 'Stop reading';
            }
        };

        actionBar.appendChild(copyBtn);
        actionBar.appendChild(retryBtn);
        actionBar.appendChild(speakBtn);
        return actionBar;
    }

    /**
     * Converts markdown-style code blocks and basic formatting
     * from the assistant response into styled HTML.
     */
    function formatAssistantMessage(text) {
        // Escape HTML first
        let safe = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');

        // Fenced code blocks: ```lang\n...\n```
        safe = safe.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, lang, code) => {
            const langLabel = lang ? lang : 'code';
            const langClass = lang ? `language-${lang}` : '';
            return `
<div class="code-wrapper">
    <div class="code-header">
        <span class="code-lang">${langLabel}</span>
        <button class="copy-code-btn" onclick="copyCode(this)"><i class="bi bi-clipboard"></i> Copy code</button>
    </div>
    <div class="code-block">
        <pre><code class="code-content ${langClass}">${code.trim()}</code></pre>
    </div>
</div>`.trim();
        });

        // Inline code: `...`
        safe = safe.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');

        // Bold: **...**
        safe = safe.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

        // Italic: *...*
        safe = safe.replace(/\*(.*?)\*/g, '<em>$1</em>');

        // Line breaks → paragraphs (split on double newlines)
        safe = safe
            .split(/\n{2,}/)
            .map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`)
            .join('');

        return safe;
    }
});
