// content-display/page.tsx
"use client";
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const ContentDisplayPage = () => {
  const [moduleTitle, setModuleTitle] = useState<string>('');
  const [moduleContent, setModuleContent] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true); // Loading state for content retrieval
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false); // NEW: Track if speech is active
  const [isReadingFinished, setIsReadingFinished] = useState<boolean>(false); // Track if initial content reading is finished
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const router = useRouter();

  // 1. Initialize SpeechSynthesis on mount and load voices
  useEffect(() => {
    if (typeof window === 'undefined') return;

    synthRef.current = window.speechSynthesis;

    const handleVoicesChanged = () => {
      const voices = synthRef.current?.getVoices();
      if (voices && voices.length > 0) {
        setVoicesLoaded(true);
        console.log("ContentDisplayPage: SpeechSynthesis voices loaded.");
      }
    };

    if (synthRef.current.onvoiceschanged !== undefined) {
      synthRef.current.onvoiceschanged = handleVoicesChanged;
    }

    // Check if voices are already loaded on initial render
    const initialVoices = synthRef.current.getVoices();
    if (initialVoices && initialVoices.length > 0) {
      setVoicesLoaded(true);
      console.log("ContentDisplayPage: SpeechSynthesis voices already loaded.");
    }
  }, []);

  // 2. Helper function to get a preferred voice
  const getPreferredVoice = useCallback(() => {
    if (!synthRef.current || !synthRef.current.getVoices || !voicesLoaded) return null;

    const voices = synthRef.current.getVoices();

    let preferredVoice = voices.find(
      (voice) => voice.lang === 'en-IN' && voice.localService
    );
    if (!preferredVoice) {
      preferredVoice = voices.find((voice) => voice.lang === 'en-IN');
    }
    if (!preferredVoice) {
      preferredVoice = voices.find(
        (voice) => voice.lang === 'en-US' && voice.localService
      );
    }
    if (!preferredVoice) {
      preferredVoice = voices.find((voice) => voice.lang === 'en-US');
    }
    if (!preferredVoice) {
      preferredVoice = voices.find((voice) => voice.lang === 'en-GB');
    }

    if (!preferredVoice && voices.length > 0) {
      preferredVoice = voices[0]; // Fallback to the first available voice
    }

    return preferredVoice;
  }, [voicesLoaded]);

  // 3. Function to speak text
  const speakText = useCallback((text: string, onStartCallback?: () => void, onEndCallback?: () => void) => {
    if (!synthRef.current || !synthRef.current.speak || !voicesLoaded) {
      console.warn("ContentDisplayPage: SpeechSynthesis not ready or voices not loaded. Cannot speak.");
      onEndCallback?.(); // Ensure callback is still called if speech can't start
      return;
    }

    if (synthRef.current.speaking) {
      synthRef.current.cancel(); // Cancel any ongoing speech
    }

    const utterance = new window.SpeechSynthesisUtterance(text);
    const voiceToUse = getPreferredVoice();
    if (voiceToUse) {
      utterance.voice = voiceToUse;
      utterance.lang = voiceToUse.lang;
    } else {
      utterance.lang = "en-US"; // Default language
    }
    utterance.rate = 1;
    utterance.pitch = 1;

    let hasEnded = false;

    utterance.onstart = () => {
      hasEnded = false;
      setIsSpeaking(true); // Set speaking state to true
      onStartCallback?.();
    };

    utterance.onend = () => {
      if (!hasEnded) {
        hasEnded = true;
        console.log("ContentDisplayPage: SpeechSynthesisUtterance ended normally.");
        setIsSpeaking(false); // Set speaking state to false
        onEndCallback?.();
      }
    };

    utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
      if (!hasEnded) {
        hasEnded = true;
        if (event.error === 'canceled') {
          console.info('ContentDisplayPage: SpeechSynthesisUtterance was canceled. (Not a real error)');
        } else {
          console.error('ContentDisplayPage: SpeechSynthesisUtterance error:', event);
          console.error('ContentDisplayPage: SpeechSynthesisUtterance error detail:', event.error);
        }
        setIsSpeaking(false); // Set speaking state to false
        onEndCallback?.();
      }
    };

    synthRef.current.speak(utterance);
  }, [getPreferredVoice, voicesLoaded]);

  // 4. Effect to load content and start speaking
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const storedTitle = localStorage.getItem('currentModuleTitle');
    const storedContent = localStorage.getItem('currentModuleContent');
    const storedSubject = localStorage.getItem('currentModuleSubject'); // Retrieve subject as well

    if (storedTitle && storedContent && storedSubject) {
      setModuleTitle(storedTitle);
      setModuleContent(storedContent);
      setIsLoading(false); // Content found, no longer loading

      // Start speaking the content automatically when the page loads
      speakText(storedContent, undefined, () => {
        console.log("Module content reading finished.");
        setIsReadingFinished(true); // Mark reading as finished
        // Speak the prompt after the main content is done
        // The prompt now suggests returning to the *previous* context
        speakText("Module content finished. Tap the screen to return to module interaction.", () => {
          // No automatic navigation here, the user needs to tap
        });
      });
    } else {
      // If no content, speak an error and navigate back to home
      setIsLoading(false); // No content to load, so stop loading state
      speakText("No module content found. Returning to main menu.", () => {
        // Clear module data from local storage if navigating back due to error
        localStorage.removeItem('currentModuleTitle');
        localStorage.removeItem('currentModuleContent');
        localStorage.removeItem('currentModuleSubject');
        router.push('/');
      });
    }

    // Cleanup for speech synthesis on component unmount
    return () => {
      if (synthRef.current && synthRef.current.speaking) {
        synthRef.current.cancel(); // Stop any ongoing speech when component unmounts
      }
    };
  }, [router, speakText]); // `speakText` is a stable callback due to `useCallback`

  // 5. Handle going back to the main menu (now explicitly for a user tap)
  const handleReturnToModuleInteraction = useCallback(() => {
    if (synthRef.current && synthRef.current.speaking) {
      synthRef.current.cancel(); // Stop speech immediately
    }
    // Clear the stored module data before navigating back
    localStorage.removeItem('currentModuleTitle');
    localStorage.removeItem('currentModuleContent');
    localStorage.removeItem('currentModuleSubject');
    
    speakText("Returning to module interaction.", undefined, () => {
      router.push('/'); // Navigate back to the main app page
    });
  }, [router, speakText]);


  return (
    <>
      <nav className="fixed top-0 left-0 w-full bg-indigo-950 bg-opacity-80 backdrop-blur shadow-lg z-50">
        <div className="max-w-5xl mx-auto px-6 py-2 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <img src="/logo.jpg" alt="Aura Logo" className="w-8 h-8 rounded-full" />
            <span className="text-2xl font-bold tracking-wider text-indigo-200">Aura</span>
          </div>
          <div className="flex gap-8 items-center">
            <a href="/" className="text-lg text-white hover:text-indigo-300 focus-visible:text-yellow-300 transition-colors font-medium outline-none">Home</a>
            <a href="/search" className="text-lg text-white hover:text-indigo-300 focus-visible:text-yellow-300 transition-colors font-medium outline-none">Help</a>
          </div>
        </div>
      </nav>

      <div
        className="fixed inset-0 pt-20 bg-gradient-to-br from-indigo-900 via-purple-900 to-gray-900 flex flex-col items-center justify-center p-8 cursor-pointer"
        onClick={isReadingFinished ? handleReturnToModuleInteraction : undefined} // Only active after reading is finished
        tabIndex={0}
        role="button"
        aria-label="Tap to return to module interaction"
      >
        <div className="max-w-4xl w-full bg-gray-800 bg-opacity-90 rounded-2xl shadow-neon p-10 transform transition-all duration-300 hover:scale-105 border-4 border-indigo-500 relative">
          <h1 className="text-5xl font-extrabold text-indigo-300 mb-8 text-center leading-tight tracking-wide border-b-4 border-indigo-400 pb-4">
            {moduleTitle || (isLoading ? "Loading Content..." : "No Content Available")}
          </h1>
          <div className="text-white text-2xl leading-relaxed whitespace-pre-wrap overflow-y-auto max-h-[calc(100vh-300px)] custom-scrollbar pr-4 font-light">
            {isLoading ? (
              <p className="text-center text-gray-400 animate-pulse">Fetching content...</p>
            ) : moduleContent ? (
              moduleContent
            ) : (
              <p className="text-center text-gray-400">Please select a module from the main menu.</p>
            )}
          </div>
          {isReadingFinished && ( // Only show prompt after reading is finished
            <p className="absolute bottom-4 left-1/2 -translate-x-1/2 text-lg text-gray-400 animate-pulse">
              Tap anywhere to return to module interaction
            </p>
          )}
        </div>
      </div>

      <style jsx>{`
        .shadow-neon {
          box-shadow: 0 0 15px rgba(139, 92, 246, 0.7), 0 0 30px rgba(139, 92, 246, 0.5), 0 0 45px rgba(139, 92, 246, 0.3);
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 12px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(40, 40, 40, 0.5);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background-color: #6366f1; /* indigo-500 */
          border-radius: 10px;
          border: 3px solid rgba(40, 40, 40, 0.5);
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background-color: #818cf8; /* indigo-400 */
        }
      `}</style>
    </>
  );
};

export default ContentDisplayPage;