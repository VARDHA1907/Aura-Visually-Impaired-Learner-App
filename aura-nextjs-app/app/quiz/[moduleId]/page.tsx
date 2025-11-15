"use client";
import React, { useState, useRef, useEffect, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";

interface QAPair {
  question: string;
  answer: string; // This is the full correct answer for display
  keywords: string[]; // This is what we should use for matching
}

interface Module {
  _id: string;
  _creationTime: number;
  title: string;
  alternativeTitles?: string[];
  description: string;
  content: string;
  spokenText: string;
  createdAt: string;
  subject: string;
  qaPairs?: QAPair[];
}

const QuizPage = () => {
  const router = useRouter();
  const params = useParams();
  const moduleId = params.moduleId as string;

  // Refs for Speech APIs
  const synthRef = useRef<SpeechSynthesis | null>(null);
  // Use useRef for SpeechRecognition instance and its related functions
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  // Using useRef to store the startListening function to break circular dependencies
  const startListeningRef = useRef<(context: "answer" | "command") => void>(() => {});


  // UI/Speech States
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [feedback, setFeedback] = useState("Tap anywhere to start the quiz.");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechApiError, setSpeechApiError] = useState<string | null>(null);

  // Quiz States
  const [quizReady, setQuizReady] = useState(false);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [quizStarted, setQuizStarted] = useState(false);
  const [hasAnswered, setHasAnswered] = useState(false);
  const [lastAnswerCorrect, setLastAnswerCorrect] = useState<boolean | null>(
    null
  );

  // Fetch module data
  const module = useQuery(api.modules.getModuleById, {
    moduleId: moduleId,
  }) as Module | undefined;

  const qaPairs = module?.qaPairs || [];
  const currentQuestion = qaPairs[currentQuestionIndex]; // Derived state, re-evaluates on index change

  // --- Speech Synthesis Setup ---
  useEffect(() => {
    if (typeof window !== "undefined") {
      synthRef.current = window.speechSynthesis;

      const handleVoicesChanged = () => {
        const voices = synthRef.current?.getVoices();
        if (voices && voices.length > 0) {
          setVoicesLoaded(true);
          setSpeechApiError(null);
          console.log("QuizPage: SpeechSynthesis voices loaded.");
        } else {
            console.warn("QuizPage: No SpeechSynthesis voices found after change event.");
            setSpeechApiError("No speech voices available. Text-to-speech may not work.");
        }
      };

      if (synthRef.current && synthRef.current.onvoiceschanged !== undefined) {
        synthRef.current.onvoiceschanged = handleVoicesChanged;
      }

      const initialVoices = synthRef.current?.getVoices();
      if (initialVoices && initialVoices.length > 0) {
        setVoicesLoaded(true);
        setSpeechApiError(null);
        console.log("QuizPage: SpeechSynthesis voices already loaded.");
      } else {
        console.warn("QuizPage: No SpeechSynthesis voices available on initial load.");
        setSpeechApiError("No speech voices available. Text-to-speech may not work.");
      }
    } else {
      console.warn("QuizPage: window is undefined, SpeechSynthesis not available.");
      setSpeechApiError("Speech features are not available in this environment.");
    }
  }, []);

  const getPreferredVoice = useCallback(() => {
    if (!synthRef.current || !voicesLoaded) return null;
    const voices = synthRef.current.getVoices();
    // Prioritize English (India, US, GB) local service voices first
    let preferredVoice =
      voices.find((v) => v.lang === "en-IN" && v.localService) ||
      voices.find((v) => v.lang === "en-US" && v.localService) ||
      voices.find((v) => v.lang === "en-GB" && v.localService) ||
      voices.find((v) => v.lang === "en-IN") ||
      voices.find((v) => v.lang === "en-US") ||
      voices.find((v) => v.lang === "en-GB") ||
      voices[0]; // Fallback to the first available voice
    return preferredVoice;
  }, [voicesLoaded]);

  const speakText = useCallback(
    (text: string, onEndCallback?: () => void) => {
      if (!synthRef.current || !synthRef.current.speak || !voicesLoaded) {
        console.warn(
          "QuizPage: SpeechSynthesis not ready or voices not loaded. Cannot speak:", text
        );
        setSpeechApiError("Speech output not ready. Please check browser settings.");
        onEndCallback?.(); // Always call callback, even if speech isn't ready
        return;
      }

      if (synthRef.current.speaking) {
        synthRef.current.cancel(); // Cancel any ongoing speech
      }
      setIsSpeaking(true); // Indicate that speech is starting

      const utterance = new window.SpeechSynthesisUtterance(text);
      const voiceToUse = getPreferredVoice();
      if (voiceToUse) {
        utterance.voice = voiceToUse;
        utterance.lang = voiceToUse.lang;
      } else {
        utterance.lang = "en-US"; // Default if no preferred voice found
        console.warn("QuizPage: Using default 'en-US' language for speech as preferred voice not found.");
      }

      utterance.rate = 1;
      utterance.pitch = 1;

      utterance.onend = () => {
        setIsSpeaking(false);
        // Only clear speechApiError if it was related to a prior speech failure,
        // not if it was a system-level issue (like no voices).
        // For 'canceled' event, we don't necessarily want to clear a critical error.
        // A 'canceled' event is a normal part of flow when we call .cancel().
        setSpeechApiError(null); // Clear error on successful end
        console.log("QuizPage: SpeechSynthesisUtterance ended.");
        onEndCallback?.(); // Always call onEndCallback
      };
      utterance.onerror = (event) => {
        setIsSpeaking(false);
        // Distinguish between 'canceled' and other errors.
        // 'canceled' is often intentional in our case.
        if (event.error === 'canceled') {
            console.log("SpeechSynthesis utterance cancelled intentionally.");
            // We might choose not to set speechApiError for 'canceled' to avoid
            // showing an error message for what could be normal user interaction.
            setSpeechApiError(null); // Clear any prior error if it was just a cancellation
        } else {
            const errorMsg = event.error ? `SpeechSynthesis error: ${event.error}` : "Unknown SpeechSynthesis error.";
            console.error(errorMsg, event);
            setSpeechApiError(`Speech output failed: ${errorMsg}. Try refreshing or checking browser settings.`);
        }
        onEndCallback?.(); // Always call onEndCallback
      };

      try {
        synthRef.current.speak(utterance);
      } catch (error) {
        setIsSpeaking(false);
        console.error("Error calling synth.speak:", error);
        setSpeechApiError(`Failed to start speech: ${error instanceof Error ? error.message : String(error)}. Reload page.`);
        onEndCallback?.(); // Always call onEndCallback
      }
    },
    [getPreferredVoice, voicesLoaded]
  );

  // Helper to process commands, returns true if a command was handled
  const checkCommands = useCallback((transcript: string): boolean => {
    if (transcript.includes("home")) {
      speakText("Returning to home page.", () => router.push("/"));
      return true;
    } else if (transcript.includes("restart")) {
      speakText("Restarting quiz.", () => {
        setCurrentQuestionIndex(0);
        setScore(0);
        setHasAnswered(false);
        setLastAnswerCorrect(null);
        setQuizStarted(true); // This will trigger the useEffect to ask the first question
      });
      return true;
    } else if (transcript.includes("review")) {
      speakText(
        "Review functionality is not yet implemented. Returning home.",
        () => router.push("/")
      );
      return true;
    } else if (transcript.includes("quit") || transcript.includes("exit")) {
      speakText("Quitting quiz. Returning to search page.", () =>
        router.push("/search")
      );
      return true;
    }
    return false; // No command was handled
  }, [speakText, router]);


  // processCommand definition needs startListeningRef.current
  const processCommand = useCallback(
    (transcript: string) => {
      if (!checkCommands(transcript)) {
        speakText(
          "Sorry, I didn't understand. Please tap and say 'home', 'restart', or 'review'.",
          () => startListeningRef.current("command") // Use the ref here
        );
      }
    },
    [checkCommands, speakText] // startListeningRef.current is not a direct dependency of this useCallback
  );

  // processAnswer definition needs startListeningRef.current (indirectly via callbacks)
  const processAnswer = useCallback(
    (transcript: string) => {
      const lowerTranscript = transcript.toLowerCase();

      // FIRST: Check if the transcript is a command
      if (checkCommands(lowerTranscript)) {
        return; // Stop processing as an answer if it was a command
      }

      // If not a command, proceed with answer processing
      if (!currentQuestion) {
        speakText("Error: No current question to process answer for.", () =>
          setFeedback("Error processing answer.")
        );
        return;
      }

      setHasAnswered(true);
      // Split the transcript into individual words for more flexible matching
      const spokenWords = lowerTranscript.split(/\s+/).filter(Boolean);

      let isCorrect = false;
      if (currentQuestion.keywords && currentQuestion.keywords.length > 0) {
        isCorrect = currentQuestion.keywords.some((keyword) => {
          const lowerKeyword = keyword.toLowerCase();
          return spokenWords.includes(lowerKeyword) || lowerTranscript.includes(lowerKeyword);
        });
      }

      if (isCorrect) {
        setScore((prev) => prev + 1);
        setLastAnswerCorrect(true);
        speakText("That's correct! Good job.", () => {
          setFeedback("Correct! Tap for the next question or say 'quit'.");
        });
      } else {
        setLastAnswerCorrect(false);
        speakText(
          `That's incorrect. The correct answer was: ${currentQuestion.answer}.`,
          () => {
            setFeedback(
              `Incorrect. Answer: ${currentQuestion.answer}. Tap for next question or say 'quit'.`
            );
          }
        );
      }
    },
    [currentQuestion, speakText, checkCommands]
  );

  // --- Speech Recognition Setup ---
  // Define the actual startListening logic and put it into the ref
  useEffect(() => {
    startListeningRef.current = (context: "answer" | "command") => {
      if (typeof window === "undefined" || !voicesLoaded) {
        const msg = "Speech recognition not available. Check browser support and ensure voices are loaded.";
        setFeedback(msg);
        setSpeechApiError(msg);
        return;
      }

      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRecognition) {
        const msg = "Speech recognition not supported in this browser.";
        setFeedback(msg);
        setSpeechApiError(msg);
        return;
      }

      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
      }

      const recognition = new SpeechRecognition();
      recognition.lang = "en-IN"; // Set to your preferred language for recognition
      recognition.interimResults = false; // Only get final results
      recognition.continuous = false; // Stop after a single utterance
      recognition.maxAlternatives = 1; // Only need the most likely transcript

      let finalTranscript = "";

      recognition.onstart = () => {
        setIsListening(true);
        setFeedback("Listening...");
        setSpeechApiError(null);
        finalTranscript = ""; // Clear previous transcript
      };

      recognition.onresult = (event: any) => {
        const last = event.results.length - 1;
        finalTranscript = event.results[last][0].transcript;
      };

      recognition.onerror = (event: any) => {
        console.error("Speech recognition error:", event.error);
        setIsListening(false);
        let errorMessage = "Could not understand. Please tap and try again.";
        if (event.error === "no-speech") {
          errorMessage = "No speech detected. Please tap and try again.";
        } else if (event.error === "audio-capture") {
          errorMessage = "Microphone not found or access denied. Check your system and browser settings. Ensure the page is served over HTTPS.";
        } else if (event.error === "not-allowed") {
          errorMessage = "Microphone access denied. Please allow microphone usage in your browser's site settings. Ensure the page is served over HTTPS.";
        } else if (event.error === "network") {
            errorMessage = "Network error. Please check your connection.";
        }
        setSpeechApiError(`Microphone failed: ${errorMessage}`);
        setFeedback(errorMessage); // Update UI feedback
      };

      recognition.onend = () => {
        setIsListening(false);
        if (finalTranscript) {
          const transcript = finalTranscript.toLowerCase().trim();
          setFeedback(`Heard: "${transcript}"`);
          if (context === "answer") {
            processAnswer(transcript); // Use the latest processAnswer
          } else if (context === "command") {
            processCommand(transcript); // Use the latest processCommand
          }
        } else {
          speakText("No speech detected. Please tap and try again.", () =>
            setFeedback("No speech detected. Tap to try again.")
          );
        }
      };

      recognitionRef.current = recognition;
      try {
          recognition.start();
      } catch (error) {
          console.error("Error starting speech recognition:", error);
          const msg = `Failed to start listening: ${error instanceof Error ? error.message : String(error)}. Tap to try again.`;
          setFeedback(msg);
          setSpeechApiError(msg);
          setIsListening(false);
      }
    };
  }, [voicesLoaded, processAnswer, processCommand, speakText]); // Dependencies for the effect

  // --- Quiz Flow Callbacks ---

  const endQuizWithListening = useCallback(() => {
    setQuizStarted(false);
    const finalScore = score;
    const totalQuestions = qaPairs.length;
    speakText(
      `Quiz finished! You scored ${finalScore} out of ${totalQuestions}. Say 'review' to go over answers, 'restart' to try again, or 'home' to return to the main menu.`,
      () => {
        setFeedback(
          `Quiz finished! Score: ${finalScore}/${totalQuestions}. Tap to say 'review', 'restart', or 'home'.`
        );
        startListeningRef.current("command"); // Use the ref here
      }
    );
  }, [score, qaPairs.length, speakText]); // Removed startListeningRef from here, as it's not a direct dependency of the callback

  const goToNextQuestionWithEndQuiz = useCallback(() => {
    if (currentQuestionIndex < qaPairs.length - 1) {
      setCurrentQuestionIndex((prev) => prev + 1);
      setHasAnswered(false); // Reset hasAnswered for the new question
      setLastAnswerCorrect(null); // Clear feedback for the next question
    } else {
      endQuizWithListening(); // Use the updated endQuiz
    }
  }, [currentQuestionIndex, qaPairs.length, endQuizWithListening]);

  const askQuestionWithListening = useCallback(() => {
    if (!quizReady || !currentQuestion) {
        console.warn("Cannot ask question: Quiz not ready or no current question.");
        if (quizReady && qaPairs.length === 0) {
            router.push("/search"); // Redirect if no questions found after quizReady
        }
        return;
    }
    setHasAnswered(false);
    setLastAnswerCorrect(null);
    speakText(
      `Question ${currentQuestionIndex + 1}: ${currentQuestion.question}`,
      () => {
        setFeedback("Say your answer now.");
        startListeningRef.current("answer"); // Use the ref here
      }
    );
  }, [quizReady, currentQuestion, currentQuestionIndex, speakText, qaPairs.length, router]);


  // --- Quiz Initialization & Flow Control ---
  useEffect(() => {
    if (module && voicesLoaded && qaPairs.length > 0) {
      setQuizReady(true);
      console.log("QuizPage: Quiz is ready (module and voices loaded).");
    } else if (module && voicesLoaded && qaPairs.length === 0) {
        speakText(
            `Module ${module?.title || "this module"} has no quiz questions. Returning to search.`,
            () => router.push("/search")
        );
    }
  }, [module, voicesLoaded, qaPairs.length, speakText, router]);

  useEffect(() => {
    if (quizReady && !quizStarted && qaPairs.length > 0) {
      speakText(
        `Welcome to the quiz for ${module?.title || "this module"}. You have ${qaPairs.length} questions. Let's begin!`,
        () => {
          setFeedback("Starting quiz...");
          setQuizStarted(true); // This state change triggers the next useEffect
        }
      );
    }
  }, [quizReady, quizStarted, module, qaPairs, speakText]);

  // Effect to automatically ask the next question or start the first one
  useEffect(() => {
    if (
      quizStarted &&
      currentQuestionIndex < qaPairs.length &&
      !hasAnswered &&
      !isSpeaking &&
      !isListening &&
      quizReady
    ) {
      askQuestionWithListening(); // Call the memoized version with listening
    }
  }, [
    quizStarted,
    currentQuestionIndex,
    qaPairs.length,
    hasAnswered,
    isSpeaking,
    isListening,
    quizReady,
    askQuestionWithListening, // Dependency
  ]);


  const handleTap = () => {
    // Stop ongoing speech/listening first
    if (isSpeaking) {
      synthRef.current?.cancel();
      setFeedback("Speech stopped. Tap again to speak.");
      setIsSpeaking(false);
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setFeedback("Listening stopped. Tap again to speak.");
      setIsListening(false);
      return;
    }

    if (speechApiError) {
        setFeedback(`Speech features are currently unavailable: ${speechApiError}. Please resolve the issue and refresh.`);
        return;
    }

    if (!quizReady) {
      setFeedback("Loading quiz data and speech capabilities. Please wait.");
      return;
    }

    // Main quiz flow logic
    if (quizStarted && currentQuestionIndex < qaPairs.length) {
      if (hasAnswered) {
        goToNextQuestionWithEndQuiz(); // Moves to next question or ends quiz
      } else {
        // If not answered, and quiz is started, re-ask the question
        askQuestionWithListening();
      }
    }
    // Quiz is not started, or has finished
    else if (!quizStarted) {
      // If quiz finished, listen for commands
      if (currentQuestionIndex >= qaPairs.length && qaPairs.length > 0) {
          speakText("Please say 'restart', 'review', or 'home'.", () => {
            setFeedback("Tap to say 'restart', 'review', or 'home'.");
            startListeningRef.current("command"); // Use the ref here
          });
      } else if (qaPairs.length > 0) {
          // Quiz not started yet, but questions exist. Start it.
          setQuizStarted(true); // This will trigger the useEffect to ask the first question
      } else {
          // No questions at all, or unhandled state
          setFeedback("No quiz questions available for this module.");
      }
    }
  };

  // Loading state for the module itself
  if (!module) {
    return (
      <div className="pt-20 bg-gradient-to-br from-indigo-900 via-purple-900 to-gray-900 flex flex-col items-center justify-center min-h-screen text-white">
        <h1 className="text-4xl font-extrabold drop-shadow mb-4">
          Loading Quiz...
        </h1>
        <p className="text-xl text-indigo-200">
          Fetching module and questions.
        </p>
      </div>
    );
  }

  // Handle case where module has no QA pairs
  if (qaPairs.length === 0) {
    return (
      <div className="pt-20 bg-gradient-to-br from-indigo-900 via-purple-900 to-gray-900 flex flex-col items-center justify-center min-h-screen text-white">
        <h1 className="text-4xl font-extrabold drop-shadow mb-4">
          No Quiz Questions
        </h1>
        <p className="text-xl text-indigo-200">
          It looks like the module "{module.title}" does not have any questions
          yet.
        </p>
        <button
          onClick={() => router.push("/search")}
          className="mt-8 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-6 rounded-full shadow-lg transition duration-300 ease-in-out transform hover:scale-105"
        >
          Go Back to Search
        </button>
      </div>
    );
  }

  return (
    <>
      <nav className="fixed top-0 left-0 w-full bg-indigo-950 bg-opacity-80 backdrop-blur shadow-lg z-50">
        <div className="max-w-5xl mx-auto px-6 py-2 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <img
              src="/logo.jpg"
              alt="Aura Logo"
              className="w-8 h-8 rounded-full"
            />
            <span className="text-2xl font-bold tracking-wider text-indigo-200">
              Aura
            </span>
          </div>
          <div className="flex gap-8 items-center">
            <a
              href="/"
              className="text-lg text-white hover:text-indigo-300 focus-visible:text-yellow-300 transition-colors font-medium outline-none"
            >
              Home
            </a>
            <a
              href="/search"
              className="text-lg text-white hover:text-indigo-300 focus-visible:text-yellow-300 transition-colors font-medium outline-none"
            >
              Search
            </a>
            <a
              href="/help"
              className="text-lg text-white hover:text-indigo-300 focus-visible:text-yellow-300 transition-colors font-medium outline-none"
            >
              Help
            </a>
          </div>
        </div>
      </nav>

      <div
        onClick={handleTap}
        className="pt-20 bg-gradient-to-br from-indigo-900 via-purple-900 to-gray-900 flex flex-col items-center cursor-pointer select-none z-40 outline-none p-4 min-h-screen overflow-y-auto"
        tabIndex={0}
      >
        <h1 className="text-4xl font-extrabold text-white drop-shadow mb-4">
          Quiz for: {module.title}
        </h1>
        <p className="text-xl text-indigo-200 mt-4 mb-8 text-center px-4">
          {feedback}
        </p>

        {speechApiError && (
            <div className="w-full max-w-xl bg-red-800 bg-opacity-70 backdrop-blur-sm rounded-xl p-4 mb-4 text-white text-center shadow-md border border-red-600">
                <strong>Speech Error:</strong> {speechApiError} <br/>
                Please ensure your microphone is enabled and your browser allows site access (check settings, especially for HTTPS).
            </div>
        )}

        <div className="flex items-center space-x-4 mb-8">
          {isListening && (
            <span className="flex items-center text-yellow-300 text-lg">
              <span className="animate-pulse mr-2">🎙️</span> Listening...
            </span>
          )}
          {isSpeaking && (
            <span className="flex items-center text-green-300 text-lg">
              <span className="animate-pulse mr-2">🔊</span> Speaking...
            </span>
          )}
        </div>

        {quizStarted && currentQuestion && (
          <div className="w-full max-w-3xl px-4 bg-gray-800 bg-opacity-70 backdrop-blur-sm rounded-xl p-8 shadow-xl border border-indigo-600">
            <p className="text-lg text-indigo-300 mb-2">
              Question {currentQuestionIndex + 1} of {qaPairs.length}
            </p>
            <h2 className="text-3xl font-bold text-white mb-4">
              {currentQuestion.question}
            </h2>
            <p className="text-xl text-gray-300 mb-6">
              Score: {score} / {currentQuestionIndex + (hasAnswered ? 1 : 0)}
            </p>
            {hasAnswered && (
              <div
                className={`p-4 rounded-lg text-white text-center font-semibold mb-4 ${
                  lastAnswerCorrect ? "bg-green-600" : "bg-red-600"
                }`}
              >
                {lastAnswerCorrect
                  ? "Correct!"
                  : `Incorrect. The answer was: ${currentQuestion.answer}.`}
              </div>
            )}
            {!hasAnswered && (
                <p className="text-lg text-indigo-400">Tap to answer.</p>
            )}
            {hasAnswered && currentQuestionIndex < qaPairs.length - 1 && (
                <p className="text-lg text-indigo-400">Tap for next question.</p>
            )}
            {hasAnswered && currentQuestionIndex === qaPairs.length - 1 && (
                <p className="text-lg text-indigo-400">Tap to finish quiz.</p>
            )}
          </div>
        )}

        {!quizStarted && qaPairs.length > 0 && currentQuestionIndex === qaPairs.length && (
          <div className="w-full max-w-xl px-4 text-center bg-gray-800 bg-opacity-70 backdrop-blur-sm rounded-xl p-8 shadow-xl border border-indigo-600">
            <h2 className="text-3xl font-bold text-white mb-4">
              Quiz Finished!
            </h2>
            <p className="text-2xl text-indigo-300 mb-6">
              Your final score: {score} / {qaPairs.length}
            </p>
            <p className="text-lg text-gray-300 mb-4">
              Tap to say 'restart', 'review', or 'home'.
            </p>
            <div className="flex justify-center gap-4">
              <button
                onClick={(e) => { e.stopPropagation(); processCommand("restart"); }}
                className="bg-indigo-700 hover:bg-indigo-800 text-white font-bold py-2 px-5 rounded-full shadow transition duration-300 ease-in-out"
              >
                Restart
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); processCommand("home"); }}
                className="bg-purple-700 hover:bg-purple-800 text-white font-bold py-2 px-5 rounded-full shadow transition duration-300 ease-in-out"
              >
                Home
              </button>
            </div>
          </div>
        )}
        {!quizStarted && qaPairs.length === 0 && (
             <p className="text-xl text-indigo-200 mt-4 mb-8 text-center px-4">
                No quiz questions available for this module.
             </p>
        )}


        <div className="fixed bottom-0 left-0 w-full bg-black bg-opacity-70 p-4 text-center text-white text-lg font-medium shadow-xl">
          Tap anywhere to speak.
        </div>
      </div>
    </>
  );
};

export default QuizPage;