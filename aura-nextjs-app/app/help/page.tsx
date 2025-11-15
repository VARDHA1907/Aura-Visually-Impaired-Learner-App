// app/help/page.tsx
"use client";
import React, { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";

// New interface for Q&A pairs (re-using from your main page if needed elsewhere)
interface QAPair {
  question: string;
  answer: string;
  keywords: string[];
}

// Help content structure
interface HelpSection {
  question: string;
  answer: string;
}

const HelpPage = () => {
  const [openSection, setOpenSection] = useState<string | null>(null); // State to control which dropdown is open
  const [feedback, setFeedback] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [hasSpokenQuestions, setHasSpokenQuestions] = useState(false); // New state to track if questions have been spoken

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const router = useRouter();
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const [voicesLoaded, setVoicesLoaded] = useState(false);

  // Define your help content here
  const helpContent: HelpSection[] = [
    {
      question: "What the app can do",
      answer: "Aura is a personalized learning application designed for visually impaired students. It offers voice-guided navigation, interactive learning modules, and the ability to search for specific topics. You can explore various subjects and ask questions about the module content, all through voice commands."
    },
    {
      question: "What are its features",
      answer: "Key features include: Voice-enabled navigation for hands-free operation, a rich library of learning modules across different subjects, a Q&A system within modules to answer your specific questions, a dedicated search functionality to find modules quickly, and text-to-speech for all content, ensuring accessibility."
    },
    {
      question: "How to use our app",
      answer: "To use Aura, simply tap anywhere on the screen to activate voice commands. You can say 'home' to go to the main screen, 'search' to find modules, or 'module' to browse subjects and select a learning module. Within a module, you can say 'content' to hear its full text, or ask specific questions related to the module. To return to the main menu from a module, say 'go back'."
    }
  ];

  // Initialize SpeechSynthesis on mount and load voices
  useEffect(() => {
    if (typeof window !== 'undefined') {
      synthRef.current = window.speechSynthesis;

      const handleVoicesChanged = () => {
        const voices = synthRef.current?.getVoices();
        if (voices && voices.length > 0) {
          setVoicesLoaded(true);
          console.log("SpeechSynthesis voices loaded.");
        }
      };

      if (synthRef.current.onvoiceschanged !== undefined) {
        synthRef.current.onvoiceschanged = handleVoicesChanged;
      }

      const initialVoices = synthRef.current.getVoices();
      if (initialVoices && initialVoices.length > 0) {
        setVoicesLoaded(true);
        console.log("SpeechSynthesis voices already loaded.");
      }
    }
  }, []);

  // Helper function to get a preferred voice
  const getPreferredVoice = useCallback(() => {
    if (!synthRef.current || !synthRef.current.getVoices || !voicesLoaded) return null;

    const voices = synthRef.current.getVoices();
    let preferredVoice = voices.find((voice) => voice.lang === 'en-IN' && voice.localService);
    if (!preferredVoice) {
      preferredVoice = voices.find((voice) => voice.lang === 'en-IN');
    }
    if (!preferredVoice) {
      preferredVoice = voices.find((voice) => voice.lang === 'en-US' && voice.localService);
    }
    if (!preferredVoice) {
      preferredVoice = voices.find((voice) => voice.lang === 'en-US');
    }
    if (!preferredVoice) {
      preferredVoice = voices.find((voice) => voice.lang === 'en-GB');
    }
    if (!preferredVoice && voices.length > 0) {
        preferredVoice = voices[0];
    }
    return preferredVoice;
  }, [voicesLoaded]);

  // Function to speak text
  const speakText = useCallback((text: string, onEndCallback?: () => void) => {
    if (!synthRef.current || !synthRef.current.speak || !voicesLoaded) {
      console.warn("SpeechSynthesis not ready or voices not loaded. Cannot speak.");
      onEndCallback?.();
      return;
    }

    if (synthRef.current.speaking) {
      synthRef.current.cancel();
    }

    const utterance = new window.SpeechSynthesisUtterance(text);
    const voiceToUse = getPreferredVoice();
    if (voiceToUse) {
      utterance.voice = voiceToUse;
      utterance.lang = voiceToUse.lang;
    } else {
      utterance.lang = "en-US";
    }
    utterance.rate = 1;
    utterance.pitch = 1;

    let hasEnded = false;

    utterance.onend = () => {
      if (!hasEnded) {
        hasEnded = true;
        console.log("SpeechSynthesisUtterance ended normally.");
        onEndCallback?.();
      }
    };
    utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
      if (!hasEnded) {
        hasEnded = true;
        if (event.error === 'canceled') {
          console.info('SpeechSynthesisUtterance was canceled. (Not a real error)');
        } else {
          console.error('SpeechSynthesisUtterance error:', event);
          console.error('SpeechSynthesisUtterance error detail:', event.error);
        }
        onEndCallback?.();
      }
    };
    utterance.onstart = () => { hasEnded = false; };

    synthRef.current.speak(utterance);
  }, [getPreferredVoice, voicesLoaded]);

  // New useEffect to speak questions on initial load
  useEffect(() => {
    if (voicesLoaded && !hasSpokenQuestions) {
      const questionsToSpeak = helpContent.map(item => item.question);
      let index = 0;

      const speakNextQuestion = () => {
        if (index < questionsToSpeak.length) {
          const question = questionsToSpeak[index];
          speakText(question, () => {
            index++;
            speakNextQuestion();
          });
        } else {
          // All questions have been spoken
          setHasSpokenQuestions(true);
          setFeedback("Questions read. Tap to ask a question, or say 'home' or 'search'.");
        }
      };

      speakText("Welcome to the Help Center. Here are some questions you can ask:", () => {
        speakNextQuestion();
      });
    }
  }, [voicesLoaded, helpContent, speakText, hasSpokenQuestions]); // Added hasSpokenQuestions as dependency

  // Function to start speech recognition
  const startListening = useCallback((context: 'navigation' | 'help_query') => {
    const SpeechRecognition =
      window.SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setFeedback("Speech recognition not supported in this browser.");
      return;
    }

    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current.onresult = null;
      recognitionRef.current.onerror = null;
      recognitionRef.current.onend = null;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    let resultProcessed = false;

    recognition.onstart = () => {
      setIsListening(true);
      setFeedback("Listening...");
      resultProcessed = false;
    };

    recognition.onresult = (event: any) => {
      if (resultProcessed) return;
      resultProcessed = true;

      const transcript = event.results[0][0].transcript.toLowerCase();
      setFeedback(`Heard: "${transcript}"`);
      setIsListening(false);

      if (context === 'navigation') {
        processNavigationCommand(transcript);
      } else if (context === 'help_query') {
        processHelpQuery(transcript);
      }
    };

    recognition.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      setIsListening(false);

      if (resultProcessed) return;
      resultProcessed = true;

      let errorMessage = "Could not understand. Please tap and try again.";
      if (event.error === 'no-speech') {
        errorMessage = "No speech detected. Please tap and try again.";
      } else if (event.error === 'network') {
        errorMessage = "Network error. Please check your connection and try again.";
      } else if (event.error === 'not-allowed') {
        errorMessage = "Microphone access denied. Please enable it in your browser settings.";
      }

      speakText(errorMessage, () => {
        setFeedback(errorMessage);
        // After error, prompt for the next action in help context
        setFeedback("Tap to ask a help question or for navigation (home/search).");
      });
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [speakText, router, helpContent, openSection]);

  // Process navigation commands
  const processNavigationCommand = useCallback((transcript: string) => {
    if (transcript.includes("home")) {
      speakText("Navigating to Home Page.", () => router.push("/"));
    } else if (transcript.includes("search")) {
      speakText("Navigating to Search Page.", () => router.push("/search"));
    } else if (transcript.includes("what can it do") || transcript.includes("what the app can do")) {
        const content = helpContent.find(item => item.question === "What the app can do");
        if (content) {
            setOpenSection("What the app can do"); // Open the dropdown
            speakText(content.answer, () => {
                setFeedback("Tap to ask another question or navigate.");
            });
        }
    } else if (transcript.includes("features") || transcript.includes("what are its features")) {
        const content = helpContent.find(item => item.question === "What are its features");
        if (content) {
            setOpenSection("What are its features"); // Open the dropdown
            speakText(content.answer, () => {
                setFeedback("Tap to ask another question or navigate.");
            });
        }
    } else if (transcript.includes("how to use") || transcript.includes("how to use the app")) {
        const content = helpContent.find(item => item.question === "How to use our app");
        if (content) {
            setOpenSection("How to use our app"); // Open the dropdown
            speakText(content.answer, () => {
                setFeedback("Tap to ask another question or navigate.");
            });
        }
    }
     else {
      speakText("Sorry, I didn't understand. Please tap again and say 'home', 'search', or a help question.", () => {
        setFeedback("Tap to speak your command.");
      });
    }
  }, [router, speakText, helpContent]);

  // Process direct help queries
  const processHelpQuery = useCallback((transcript: string) => {
    const lowerTranscript = transcript.toLowerCase();
    let foundAnswer = false;

    for (const item of helpContent) {
      if (lowerTranscript.includes(item.question.toLowerCase().replace(/our/g, 'the')) ||
          lowerTranscript.includes(item.question.toLowerCase().replace(/the app/g, 'it')) ||
          (item.question.toLowerCase().includes('what the app can do') && (lowerTranscript.includes('what can it do') || lowerTranscript.includes('what can the app do'))) ||
          (item.question.toLowerCase().includes('what are its features') && (lowerTranscript.includes('features') || lowerTranscript.includes('what features'))) ||
          (item.question.toLowerCase().includes('how to use our app') && (lowerTranscript.includes('how to use') || lowerTranscript.includes('how to operate')))
      ) {
        setOpenSection(item.question); // Open the corresponding dropdown
        speakText(item.answer, () => {
          setFeedback("Tap to ask another question or navigate.");
        });
        foundAnswer = true;
        break;
      }
    }

    if (!foundAnswer) {
      speakText("I couldn't find an answer to that specific question. You can ask 'what the app can do', 'what are its features', 'how to use our app', or say 'home' or 'search'.", () => {
        setFeedback("Tap to speak your command.");
      });
    }
  }, [speakText, helpContent]);


  const handleTap = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setFeedback("Listening stopped. Tap again to speak.");
      return;
    }

    if (!voicesLoaded) {
      setFeedback("Loading speech capabilities, please wait...");
      return;
    }
    // Only prompt for action if questions have been spoken
    if (hasSpokenQuestions) {
        speakText("You can ask a question from the list, or say 'home' or 'search'.", () => {
            startListening('navigation');
        });
    } else {
        setFeedback("Still introducing help topics. Please wait.");
    }
  };

  const handleDropdownClick = (question: string, answer: string) => {
    if (openSection === question) {
      setOpenSection(null); // Close if already open
      if (synthRef.current?.speaking) {
        synthRef.current.cancel();
      }
    } else {
      setOpenSection(question); // Open the clicked section
      // Speak the question first, then the answer
      speakText(question + ". " + answer);
    }
  };

  return (
    <>
      {/* Navigation Bar (from your original page.tsx) */}
      <nav className="fixed top-0 left-0 w-full bg-indigo-950 bg-opacity-80 backdrop-blur shadow-lg z-50">
        <div className="max-w-5xl mx-auto px-6 py-2 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <img src="/logo.jpg" alt="Aura Logo" className="w-8 h-8 rounded-full" />
            <span className="text-2xl font-bold tracking-wider text-indigo-200">Aura</span>
          </div>
          <div className="flex gap-8 items-center">
            <a href="/" className="text-lg text-white hover:text-indigo-300 focus-visible:text-yellow-300 transition-colors font-medium outline-none">Home</a>
            <a href="/search" className="text-lg text-white hover:text-indigo-300 focus-visible:text-yellow-300 transition-colors font-medium outline-none">Search</a>
            <a href="/help" className="text-lg text-white hover:text-indigo-300 focus-visible:text-yellow-300 transition-colors font-medium outline-none">Help</a>
          </div>
        </div>
      </nav>

      <div
        onClick={handleTap}
        className="fixed inset-0 pt-20 bg-gradient-to-br from-indigo-900 via-purple-900 to-gray-900 flex flex-col justify-start items-center cursor-pointer select-none z-40 outline-none p-4 overflow-y-auto"
        tabIndex={0}
      >
        <h1 className="text-4xl font-extrabold text-white drop-shadow mb-8 text-center">Help Center</h1>

        <div className="w-full max-w-2xl space-y-4 mb-20"> {/* Max width for content, increased bottom margin */}
          {helpContent.map((section, index) => (
            <div key={index} className="bg-gray-800 bg-opacity-70 rounded-lg shadow-lg overflow-hidden transition-all duration-300 ease-in-out"> {/* Changed to rounded-lg */}
              <button
                className="w-full flex justify-between items-center p-4 text-left text-xl font-semibold text-indigo-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 hover:bg-gray-700"
                // If open, apply rounded-t-lg; if closed, apply rounded-lg for full button appearance
                className={`${openSection === section.question ? 'rounded-t-lg' : 'rounded-lg'} w-full flex justify-between items-center p-4 text-left text-xl font-semibold text-indigo-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 hover:bg-gray-700`}
                onClick={(e) => {
                  e.stopPropagation(); // Prevent handleTap from firing
                  handleDropdownClick(section.question, section.answer);
                }}
                aria-expanded={openSection === section.question}
                aria-controls={`panel-${index}`}
              >
                <span>{section.question}</span>
                <svg
                  className={`w-6 h-6 transform transition-transform duration-300 ${
                    openSection === section.question ? 'rotate-180' : 'rotate-0'
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path>
                </svg>
              </button>
              {openSection === section.question && (
                <div id={`panel-${index}`} className="px-6 pb-4 pt-2 text-white text-lg leading-relaxed bg-gray-900 bg-opacity-60 rounded-b-lg"> {/* Ensure rounded-b-lg here */}
                  <p>{section.answer}</p>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Feedback/Listening Box - Positioned absolutely at the bottom, above the footer */}
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 bg-gray-800 bg-opacity-75 px-6 py-3 rounded-lg z-20">
          <span className="text-lg text-indigo-200">
            {!voicesLoaded ? "Loading speech capabilities..." : (isListening ? "Listening..." : feedback)}
          </span>
        </div>

        {/* Footer - Positioned absolutely at the very bottom */}
        <footer className="absolute bottom-4 left-0 w-full flex justify-center z-30">
          <span className="text-sm text-gray-300 bg-gray-900 bg-opacity-50 px-3 py-1 rounded-full">
            © {new Date().getFullYear()} Aura App. All rights reserved.
          </span>
        </footer>
      </div>
    </>
  );
};

export default HelpPage;