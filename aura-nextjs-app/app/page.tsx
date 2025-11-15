// app/page.tsx
"use client";
import React, { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation } from "convex/react"; // ADDED useMutation
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel"; // ADDED Id type

interface QAPair {
  question: string;
  answer: string;
  keywords: string[];
}

interface Module {
  _id: Id<"modules">; // Changed to Id<'modules'>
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

// ADDED UserProgress interface
interface UserProgress {
  _id: Id<"userProgress">;
  userId: Id<"users">;
  moduleId: Id<"modules">;
  status: "started" | "completed";
  lastAccessed: number;
  completionPercentage?: number;
  moduleTitle?: string; // Enriched data from getUserProgress query
  moduleSubject?: string; // Enriched data from getUserProgress query
}

const Home = () => {
  // MODIFIED initial phase to 0, login phase will be 1, existing command phase will be 2
  const [phase, setPhase] = useState(0); // 0: Initial Load, 1: Login, 2: Main Commands, 3: Subject Selection, 4: Module List, 5: Module Interaction
  const [feedback, setFeedback] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);
  const [currentModuleContent, setCurrentModuleContent] =
    useState<Module | null>(null);

  // NEW STATE FOR USER AUTHENTICATION
  const [currentUserId, setCurrentUserId] = useState<Id<"users"> | null>(null);
  const [currentUsername, setCurrentUsername] = useState<string | null>(null);
  const [loginFeedback, setLoginFeedback] = useState(""); // For login-specific feedback

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const router = useRouter();
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const [voicesLoaded, setVoicesLoaded] = useState(false);

  // Fetch all unique subjects
  const subjects = useQuery(api.modules.getSubjects);

  // Conditionally fetch modules based on selectedSubject
  const modules = useQuery(
    api.modules.getModulesBySubject,
    selectedSubject ? { subject: selectedSubject } : "skip"
  ) as Module[] | undefined;

  // NEW: Convex mutations for user management
  const getUserByUsername = useQuery(
    api.users.getUserByUsername,
    currentUsername ? { username: currentUsername } : "skip"
  );
  const createUser = useMutation(api.users.createUser);
  const updateModuleProgress = useMutation(api.users.updateModuleProgress);
  const userProgress = useQuery(
    api.users.getUserProgress,
    currentUserId ? { userId: currentUserId } : "skip"
  );

  // Initialize SpeechSynthesis on mount and load voices
  useEffect(() => {
    if (typeof window !== "undefined") {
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
    if (!synthRef.current || !synthRef.current.getVoices || !voicesLoaded)
      return null;

    const voices = synthRef.current.getVoices();

    let preferredVoice = voices.find(
      (voice) => voice.lang === "en-IN" && voice.localService
    );
    if (!preferredVoice) {
      preferredVoice = voices.find((voice) => voice.lang === "en-IN");
    }
    if (!preferredVoice) {
      preferredVoice = voices.find(
        (voice) => voice.lang === "en-US" && voice.localService
      );
    }
    if (!preferredVoice) {
      preferredVoice = voices.find((voice) => voice.lang === "en-US");
    }
    if (!preferredVoice) {
      preferredVoice = voices.find((voice) => voice.lang === "en-GB");
    }

    if (!preferredVoice && voices.length > 0) {
      preferredVoice = voices[0];
    }

    return preferredVoice;
  }, [voicesLoaded]);

  // Function to speak text
  const speakText = useCallback(
    (text: string, onEndCallback?: () => void) => {
      if (!synthRef.current || !synthRef.current.speak || !voicesLoaded) {
        console.warn(
          "SpeechSynthesis not ready or voices not loaded. Cannot speak."
        );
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
          if (event.error === "canceled") {
            console.info(
              "SpeechSynthesisUtterance was canceled. (Not a real error)"
            );
          } else {
            console.error("SpeechSynthesisUtterance error:", event);
            console.error("SpeechSynthesisUtterance error detail:", event.error);
          }
          onEndCallback?.();
        }
      };
      utterance.onstart = () => {
        hasEnded = false;
      };

      synthRef.current.speak(utterance);
    },
    [getPreferredVoice, voicesLoaded]
  );

  // Function to start speech recognition
  const startListening = useCallback(
    (
      context:
        | "username"
        | "command"
        | "subject"
        | "module"
        | "query_or_content"
    ) => {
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

        if (context === "username") {
          handleUsernameInput(transcript);
        } else if (context === "command") {
          processCommand(transcript);
        } else if (context === "subject") {
          processSubjectSelection(transcript);
        } else if (context === "module") {
          processModuleSelection(transcript);
        } else if (context === "query_or_content") {
          // Handle interaction with selected module
          if (transcript.includes("content") || transcript.includes("read")) {
            if (currentModuleContent) {
              // Update progress to 'started' if it's not already 'completed'
              if (currentUserId && currentModuleContent._id) {
                updateModuleProgress({
                  userId: currentUserId,
                  moduleId: currentModuleContent._id,
                  status: "started",
                  completionPercentage: 0, // Assuming starting content is 0%
                });
              }

              localStorage.setItem(
                "currentModuleTitle",
                currentModuleContent.title
              );
              localStorage.setItem(
                "currentModuleContent",
                currentModuleContent.content
              );
              localStorage.setItem(
                "currentModuleSubject",
                currentModuleContent.subject
              ); // Store subject too
              localStorage.setItem("currentModuleId", currentModuleContent._id); // Store ID for progress updates

              speakText(
                `Displaying content for ${currentModuleContent.title}.`,
                () => {
                  router.push("/content-display"); // Navigate to the content display page
                }
              );
            } else {
              speakText(
                "No module content loaded. Please select a module first.",
                () => {
                  setPhase(2); // Go back to main commands
                  setFeedback("Tap to speak your command: help, search or module.");
                }
              );
            }
          } else if (
            transcript.includes("go back") ||
            transcript.includes("main menu")
          ) {
            setSelectedSubject(null);
            setCurrentModuleContent(null);
            speakText("Returning to main menu.", () => {
              setPhase(2); // Go back to main commands
              setFeedback("Tap to speak your command: help, search or module.");
            });
          } else {
            processModuleQuery(transcript); // Process as a question for the current module
          }
        }
      };

      recognition.onerror = (event: any) => {
        console.error("Speech recognition error:", event.error);
        setIsListening(false);

        if (resultProcessed) return;
        resultProcessed = true;

        let errorMessage = "Could not understand. Please tap and try again.";
        if (event.error === "no-speech") {
          errorMessage = "No speech detected. Please tap and try again.";
        } else if (event.error === "network") {
          errorMessage =
            "Network error. Please check your connection and try again.";
        } else if (event.error === "not-allowed") {
          errorMessage =
            "Microphone access denied. Please enable it in your browser settings.";
        }

        speakText(errorMessage, () => {
          setFeedback(errorMessage);
          if (context === "username") {
            setPhase(1); // Stay in login phase
            setLoginFeedback("Tap to speak your username.");
          } else if (phase === 3) {
            // Subject selection
            setPhase(3);
            setFeedback("Tap to speak a subject name.");
          } else if (phase === 4) {
            // Module selection
            setPhase(4);
            setFeedback(`Tap to speak a module title for ${selectedSubject}.`);
          } else if (phase === 5) {
            // Module interaction
            setPhase(5);
            setFeedback(
              `Tap to say "content" or ask a question about ${currentModuleContent?.title}.`
            );
          } else {
            // Main command
            setPhase(2); // Back to main commands
            setFeedback("Tap to speak your command: help, search or module.");
          }
        });
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    },
    [
      modules,
      subjects,
      router,
      speakText,
      phase,
      feedback,
      selectedSubject,
      currentModuleContent,
      currentUserId,
      updateModuleProgress,
    ]
  );

  // NEW: Handle username input and login/signup
  const handleUsernameInput = useCallback(
    async (transcript: string) => {
      const inputUsername = transcript.trim();
      if (!inputUsername) {
        speakText("Please speak your username clearly.", () => {
          setPhase(1); // Stay in login phase
          setLoginFeedback("Tap to speak your username.");
        });
        return;
      }

      setLoginFeedback(`Checking for user: ${inputUsername}...`);
      setCurrentUsername(inputUsername); // Set currentUsername to trigger the query
    },
    [speakText]
  );

  // NEW: Effect to react to getUserByUsername query result
  useEffect(() => {
    const handleUserCheck = async () => {
      if (currentUsername && getUserByUsername !== undefined) {
        if (getUserByUsername) {
          // User found, log them in
          setCurrentUserId(getUserByUsername._id);
          localStorage.setItem("aura_userId", getUserByUsername._id);
          localStorage.setItem("aura_username", getUserByUsername.username);
          speakText(
            `Welcome back, ${getUserByUsername.username}! Tap to speak your command: help, search or module.`,
            () => {
              setPhase(2); // Transition to main commands
              setFeedback("Tap to speak your command: help, search or module.");
              setLoginFeedback(""); // Clear login feedback
            }
          );
        } else {
          // User not found, create a new one
          speakText(
            `Creating a new account for ${currentUsername}. Welcome!`,
            async () => {
              try {
                const newUserId = await createUser({ username: currentUsername });
                setCurrentUserId(newUserId);
                localStorage.setItem("aura_userId", newUserId);
                localStorage.setItem("aura_username", currentUsername);
                setPhase(2); // Transition to main commands
                setFeedback("Tap to speak your command: help, search or module.");
                setLoginFeedback(""); // Clear login feedback
              } catch (error) {
                console.error("Failed to create user:", error);
                speakText(
                  "Failed to create account. Please try again with a different username.",
                  () => {
                    setPhase(1); // Stay in login phase
                    setLoginFeedback("Tap to speak your username.");
                    setCurrentUsername(null); // Reset username to re-prompt
                  }
                );
              }
            }
          );
        }
      }
    };

    handleUserCheck();
  }, [currentUsername, getUserByUsername, createUser, speakText]);

  // NEW: Initial load effect to check for existing login
  useEffect(() => {
    if (voicesLoaded && phase === 0) {
      const storedUserId = localStorage.getItem("aura_userId");
      const storedUsername = localStorage.getItem("aura_username");

      if (storedUserId && storedUsername) {
        setCurrentUserId(storedUserId as Id<"users">); // Cast to Id<"users">
        setCurrentUsername(storedUsername);
        speakText(
          `Welcome back, ${storedUsername}! Tap to speak your command: help, search or module.`,
          () => {
            setPhase(2); // Skip login, go straight to commands
            setFeedback("Tap to speak your command: help, search or module.");
          }
        );
      } else {
        speakText("Welcome to Aura app. Please speak your username.", () => {
          setPhase(1); // Go to login phase
          setLoginFeedback("Tap to speak your username.");
        });
      }
    }
  }, [voicesLoaded, phase, speakText]);

  // Process user commands
  const processCommand = useCallback(
    (transcript: string) => {
      if (transcript.includes("help")) {
        speakText("Navigating to Help Page...", () => router.push("/help"));
      } else if (transcript.includes("search")) {
        speakText("Navigating to Search Page...", () => router.push("/search"));
      } else if (transcript.includes("logout")) { // ADDED LOGOUT COMMAND HANDLING
        localStorage.removeItem("aura_userId");
        localStorage.removeItem("aura_username");
        setCurrentUserId(null);
        setCurrentUsername(null);
        setPhase(0); // Go back to initial state to trigger re-login flow
        speakText("You have been logged out.", () => {
          setFeedback("Tap anywhere to start Aura.");
        });
      }
      else if (
        transcript.includes("module") ||
        transcript.includes("mod") ||
        transcript.includes("modules")
      ) {
        if (subjects && subjects.length > 0) {
          const subjectList = subjects.join(", and ");
          speakText(
            `Which subject would you like to learn about? Available subjects are: ${subjectList}. Please tap again and say the subject name.`,
            () => {
              setPhase(3); // Subject selection phase
              setFeedback("Tap to speak a subject name.");
            }
          );
        } else {
          speakText(
            "No subjects found. Please tap again and say help, search, or module.",
            () => {
              setPhase(2); // Back to main commands
              setFeedback("Tap to speak your command: help, search or module.");
            }
          );
        }
      } else {
        speakText(
          "Sorry, I didn't understand. Please tap again and say help, search or module.",
          () => {
            setPhase(2); // Back to main commands
            setFeedback("Tap to speak your command: help, search or module.");
          }
        );
      }
    },
    [subjects, router, speakText]
  );

  // Process subject selection
  const processSubjectSelection = useCallback(
    (transcript: string) => {
      if (subjects && subjects.length > 0) {
        const matchedSubject = subjects.find(
          (sub: string) =>
            transcript.toLowerCase().includes(sub.toLowerCase()) ||
            sub.toLowerCase().includes(transcript.toLowerCase())
        );

        if (matchedSubject) {
          setSelectedSubject(matchedSubject);
          speakText(`You selected ${matchedSubject}. Fetching modules...`, () => {
            setFeedback(`Tap to speak a module title for ${matchedSubject}.`);
            // The actual phase change to 4 (module list) happens in the useEffect below
          });
        } else {
          speakText(
            "Could not find that subject. Please tap again and say the subject name clearly.",
            () => {
              setPhase(3); // Stay in subject selection phase
              setFeedback("Tap to speak a subject name.");
            }
          );
        }
      } else {
        speakText(
          "No subjects available. Please tap again and say help, search or module.",
          () => {
            setPhase(2); // Back to main commands
            setFeedback("Tap to speak your command: help, search or module.");
          }
        );
      }
    },
    [subjects, speakText]
  );

  // Process module selection - MODIFIED to transition to phase 5 and check alternative titles
  const processModuleSelection = useCallback(
    (transcript: string) => {
      if (modules && modules.length > 0) {
        const lowerTranscript = transcript.toLowerCase();
        const match = modules.find(
          (mod: Module) =>
            lowerTranscript.includes(mod.title.toLowerCase()) ||
            mod.title.toLowerCase().includes(lowerTranscript) ||
            (mod.alternativeTitles &&
              mod.alternativeTitles.some((altTitle) =>
                lowerTranscript.includes(altTitle.toLowerCase())
              )) // NEW: Check alternative titles
        );

        if (match) {
          setCurrentModuleContent(match); // Store the selected module
          speakText(
            `You selected module: ${match.title}. Would you like to hear the content, or do you have a question about it? You can also say 'go back' to return to the main menu.`,
            () => {
              setFeedback(
                `Tap to say "content" to hear the module, or ask a question.`
              );
              setPhase(5); // NEW phase for Q&A / module interaction
            }
          );
        } else {
          speakText(
            `Could not find that module in ${selectedSubject}. Please tap again and say the module title clearly.`,
            () => {
              setPhase(4); // Stay in module selection phase
              setFeedback(`Tap to speak a module title for ${selectedSubject}.`);
            }
          );
        }
      } else {
        speakText(
          `No modules available for ${selectedSubject}. Please tap again and say help, search or module.`,
          () => {
            setSelectedSubject(null);
            setPhase(2); // Back to main commands
            setFeedback("Tap to speak your command: help, search or module.");
          }
        );
      }
    },
    [modules, speakText, selectedSubject]
  );

  const processModuleQuery = useCallback(
    (transcript: string) => {
      // Check if a module is selected and if it has qaPairs
      if (
        !currentModuleContent ||
        !currentModuleContent.qaPairs ||
        currentModuleContent.qaPairs.length === 0
      ) {
        speakText(
          "I don't have specific answers for this module yet. You can ask about a different module, hear the content, or say 'go back'.",
          () => {
            setFeedback(`Tap to say "content" or 'go back'.`);
            setPhase(5); // Stay in module interaction phase
          }
        );
        return;
      }

      const lowerTranscript = transcript.toLowerCase();
      let bestMatch: QAPair | null = null;
      let highestScore = 0;

      for (const qa of currentModuleContent.qaPairs) {
        let currentScore = 0;

        for (const keyword of qa.keywords) {
          if (lowerTranscript.includes(keyword.toLowerCase())) {
            currentScore++;
          }
        }

        if (currentScore > highestScore) {
          highestScore = currentScore;
          bestMatch = qa;
        }
      }

      if (bestMatch && highestScore > 0) {
        speakText(bestMatch.answer, () => {
          setFeedback(
            `Answered: "${bestMatch!.answer}". Tap to ask another question or say "go back".`
          );
          setPhase(5); // Stay in Q&A phase
        });
      } else {
        speakText(
          "I couldn't find a clear answer to that question in this module. Please try rephrasing or ask a different question, or say 'go back'.",
          () => {
            setFeedback("Tap to ask another question about this module.");
            setPhase(5); // Stay in Q&A phase
          }
        );
      }
    },
    [currentModuleContent, speakText]
  );

  useEffect(() => {
    // This effect now correctly handles the transition from subject selection (phase 3)
    // to displaying modules (phase 4).
    if (
      voicesLoaded &&
      phase === 3 &&
      selectedSubject &&
      modules !== undefined
    ) {
      if (modules.length > 0) {
        const titles = modules.map((mod) => mod.title).join(", and ");
        speakText(
          `Available modules for ${selectedSubject} are: ${titles}. Please tap again and say the title you want to hear.`,
          () => {
            setPhase(4); // Transition to module selection phase
            setFeedback(`Tap to speak a module title for ${selectedSubject}.`);
          }
        );
      } else {
        speakText(
          `No modules found for ${selectedSubject}. Please tap again and say a different subject, or say help, search, or module.`,
          () => {
            setPhase(3); // Stay in subject selection phase
            setFeedback("Tap to speak a subject name.");
            setSelectedSubject(null);
          }
        );
      }
    } else if (selectedSubject === null && phase === 4) {
      // If we are in module selection phase but no subject is selected, go back to commands
      setPhase(2);
      setFeedback("Tap to speak your command: help, search or module.");
    }
  }, [phase, selectedSubject, modules, speakText, voicesLoaded]);

  // Main tap handler
  const handleTap = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setFeedback("Listening stopped. Tap again to speak.");
      return;
    }

    if (!voicesLoaded && phase !== 0) {
      setFeedback("Still loading speech capabilities. Please wait a moment.");
      return;
    }

    if (phase === 0) {
      // Initial state, handled by useEffect for initial welcome/login check
      if (!voicesLoaded) {
        setFeedback("Loading speech capabilities, please wait...");
      }
      // The useEffect will handle speaking the welcome message and setting phase to 1 or 2
    } else if (!voicesLoaded) {
      setFeedback("Still loading speech capabilities. Please wait a moment.");
      return;
    } else if (phase === 1) {
      // Login phase: asking for username
      startListening("username");
    } else if (phase === 2) {
      // Main commands: help, search, module
      startListening("command");
    } else if (phase === 3) {
      // User is selecting a subject
      startListening("subject");
    } else if (phase === 4) {
      // User is selecting a module for the selected subject
      startListening("module");
    } else if (phase === 5) {
      // User is interacting with a selected module (Q&A or hear content)
      startListening("query_or_content");
    } else {
      speakText(
        "Something went wrong. Please tap and say help, search, or module.",
        () => {
          setPhase(2); // Default back to main commands
          setFeedback("Tap to speak your command: help, search or module.");
        }
      );
    }
  };

  // Calculate overall progress for display
  const totalModules = modules?.length || 0;
  const completedModules =
    userProgress?.filter((p) => p.status === "completed").length || 0;
  const overallProgressPercentage =
    totalModules > 0 ? Math.round((completedModules / totalModules) * 100) : 0;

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
            {currentUsername && (
              <button
                onClick={() => {
                  localStorage.removeItem("aura_userId");
                  localStorage.removeItem("aura_username");
                  setCurrentUserId(null);
                  setCurrentUsername(null);
                  setPhase(0); // Go back to initial state to trigger re-login flow
                  speakText("You have been logged out.", () => {
                    setFeedback("Tap anywhere to start Aura.");
                  });
                }}
                className="text-lg text-white hover:text-indigo-300 focus-visible:text-yellow-300 transition-colors font-medium outline-none"
              >
                Logout
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <div
        onClick={handleTap}
        className="fixed inset-0 pt-20 bg-gradient-to-br from-indigo-900 via-purple-900 to-gray-900 flex flex-col justify-center items-center cursor-pointer select-none z-40 outline-none"
        tabIndex={0}
      >
        {phase === 0 ? (
          <div className="flex flex-col items-center">
            <div className="mb-8">
              <img
                src="/logo.jpg"
                alt="Aura Logo"
                className="w-24 h-24 rounded-full shadow-lg"
              />
            </div>
            <h1 className="text-4xl font-extrabold text-white drop-shadow mb-6">
              Tap anywhere to start Aura
            </h1>
            <span className="text-lg text-indigo-200 animate-bounce mt-2">
              Empowering vision through sound
            </span>
          </div>
        ) : (
          <div className="relative flex flex-col items-center justify-start h-full w-full pt-8 pb-32 px-4">
            {" "}
            {/* Added relative, h-full, w-full, pt/pb/px */}
            <div className="mb-6">
              <img
                src="/logo.jpg"
                alt="Aura Logo"
                className="w-20 h-20 rounded-full shadow-lg"
              />
            </div>
            <h1 className="text-5xl font-bold text-indigo-200 mb-4">
              Aura App
            </h1>

            {/* NEW: Welcome Back message and Progress Bar */}
            {currentUsername && phase !== 1 && (
              <div className="text-center mb-8">
                <p className="text-2xl text-white font-semibold mb-2">
                  Welcome back, {currentUsername}!
                </p>
                <div className="w-64 bg-gray-700 rounded-full h-4">
                  <div
                    className="bg-green-500 h-4 rounded-full"
                    style={{ width: `${overallProgressPercentage}%` }}
                  ></div>
                </div>
                <p className="text-sm text-gray-300 mt-1">
                  Overall Progress: {overallProgressPercentage}% (
                  {completedModules}/{totalModules} modules completed)
                </p>
              </div>
            )}

            <p className="text-xl text-white font-medium text-center max-w-xl mb-6">
              Welcome to your personalized, voice-enabled learning experience for
              visually impaired students.
            </p>
            {/* Display login-specific feedback */}
            {phase === 1 && (
              <div className="text-lg text-indigo-200 mb-4">
                {loginFeedback || "Tap to speak your username."}
              </div>
            )}

            <div className="absolute bottom-16 left-1/2 -translate-x-1/2 bg-gray-800 bg-opacity-75 px-6 py-3 rounded-lg z-20">
              <span className="text-lg text-indigo-200">
                {!voicesLoaded
                  ? "Loading speech capabilities..."
                  : isListening
                  ? "Listening..."
                  : feedback}
              </span>
            </div>
          </div>
        )}

        <footer className="absolute bottom-4 left-0 w-full flex justify-center z-30">
          <span className="text-sm text-gray-300 bg-gray-900 bg-opacity-50 px-3 py-1 rounded-full">
            © {new Date().getFullYear()} Aura App. All rights reserved.
          </span>
        </footer>
      </div>
    </>
  );
};

export default Home;