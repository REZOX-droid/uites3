# HAZE 2.0 - AI Workspace

A modern, premium, and professional AI workspace built with a Vanilla JavaScript frontend and FastAPI backend, integrating with OpenRouter API.

## Features
- **Multi-Model Support**: Chat with GPT, Gemini, and Claude seamlessly.
- **Premium UI**: Glassmorphism, smooth animations, dark-mode default with light mode support.
- **Typewriter Effect**: Hero section features dynamic looping sentences.
- **Responsive**: Sidebar collapses into a hamburger menu on mobile devices.
- **Secure Architecture**: Backend securely handles API keys, never exposing them in the frontend.

## Installation

### Prerequisites
- Python 3.8+
- Node.js (Optional, but useful if you want to use a live-server for frontend)

### Backend Setup
1. **Navigate to the project root.** (where `main.py` is located)
2. **Install Python dependencies**:
   ```bash
   pip install -r requirements.txt
   ```
3. **Configure API Key**:
   - Create a file named `.env` in the same directory.
   - Copy the contents of `.env.example` to `.env`.
   - Add your OpenRouter API Key to the `.env` file:
     ```
     OPENROUTER_API_KEY=your_actual_key_here
     ```

## Running the Application

### 1. Start the Backend Server
Run the FastAPI application using uvicorn:
```bash
uvicorn main:app --reload
```
The backend server will start at `http://localhost:8000`.

### 2. Start the Frontend
You can simply open the `index.html` file in your browser:
- Double click `index.html` OR
- Use a local development server like VSCode Live Server.

## Architecture
- `index.html`, `style.css`, `script.js` form the frontend. They send POST requests to `http://localhost:8000/api/chat`.
- `main.py` is the FastAPI backend. It receives requests, injects the OpenRouter API key securely, calls OpenRouter, and returns the response back to the frontend.
