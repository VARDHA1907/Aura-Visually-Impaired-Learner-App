"use client";
import React, { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

interface QAPair {
  question: string;
  answer: string;
  keywords: string[];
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

const SearchPage = () => {
  const router = useRouter();
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);

  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [feedback, setFeedback] = useState("Tap anywhere to start.");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [currentPage, setCurrentPage] = useState<"modules" | "quiz_intro">(
    "modules"
  );
  const [selectedModuleForQuiz, setSelectedModuleForQuiz] =
    useState<Module | null>(null);

  const initialAnnouncementMadeRef = useRef(false);

  const allModules = useQuery(
    api.modules.getAllModules
  ) as Module[] | undefined;

  useEffect(() => {
    if (typeof window !== "undefined") {
      synthRef.current = window.speechSynthesis;

      const handleVoicesChanged = () => {
        const voices = synthRef.current?.getVoices();
        if (voices && voices.length > 0) {
          setVoicesLoaded(true);
          console.log("SearchPage: SpeechSynthesis voices loaded.");
        }
      };

      if (synthRef.current.onvoiceschanged !== undefined) {
        synthRef.current.onvoiceschanged = handleVoicesChanged;
      }

      const initialVoices = synthRef.current.getVoices();
      if (initialVoices && initialVoices.length > 0) {
        setVoicesLoaded(true);
        console.log("SearchPage: SpeechSynthesis voices already loaded.");
      }
    }
  }, []);

  const getPreferredVoice = useCallback(() => {
    if (!synthRef.current || !synthRef.current.getVoices || !voicesLoaded)
      return null;
    const voices = synthRef.current.getVoices();
    let preferredVoice =
      voices.find((v) => v.lang === "en-IN" && v.localService) ||
      voices.find((v) => v.lang === "en-IN") ||
      voices.find((v) => v.lang === "en-US" && v.localService) ||
      voices.find((v) => v.lang === "en-US") ||
      voices.find((v) => v.lang === "en-GB") ||
      voices[0];
    return preferredVoice;
  }, [voicesLoaded]);

  const speakText = useCallback(
    (text: string, onEndCallback?: () => void) => {
      if (!synthRef.current || !synthRef.current.speak || !voicesLoaded) {
        console.warn(
          "SearchPage: SpeechSynthesis not ready or voices not loaded. Cannot speak."
        );
        onEndCallback?.();
        return;
      }

      if (synthRef.current.speaking) {
        synthRef.current.cancel();
        setIsSpeaking(false);
      }
      setIsSpeaking(true);

      const utterance = new window.SpeechSynthesisUtterance(text);
      const voiceToUse = getPreferredVoice();
      if (voiceToUse) {
        utterance.voice = voiceToUse;
        utterance.lang = voiceToUse.lang;
      } else utterance.lang = "en-US";

      utterance.rate = 1;
      utterance.pitch = 1;

      utterance.onend = () => {
        setIsSpeaking(false);
        console.log("SearchPage: SpeechSynthesisUtterance ended.");
        onEndCallback?.();
      };
      utterance.onerror = (event) => {
        setIsSpeaking(false);
        console.error("SpeechSynthesis error:", event);
        onEndCallback?.();
      };

      synthRef.current.speak(utterance);
    },
    [getPreferredVoice, voicesLoaded]
  );

  const findModuleByTranscript = useCallback(
    (transcript: string): Module | undefined => {
      const lowerTranscript = transcript.toLowerCase();
      return allModules?.find(
        (mod) =>
          lowerTranscript.includes(mod.title.toLowerCase()) ||
          mod.title.toLowerCase().includes(lowerTranscript) ||
          (mod.alternativeTitles &&
            mod.alternativeTitles.some((alt) =>
              lowerTranscript.includes(alt.toLowerCase())
            ))
      );
    },
    [allModules]
  );

  // Define these functions before startListening
  const processQuizCommand = useCallback(
    (transcript: string) => {
      if (transcript.includes("start quiz")) {
        if (selectedModuleForQuiz) {
          speakText(
            `Starting quiz for ${selectedModuleForQuiz.title}. Good luck!`,
            () => {
              router.push(`/quiz/${selectedModuleForQuiz._id}`);
            }
          );
        } else {
          speakText(
            "Please select a module first by saying its title, then say 'start quiz'. Or, say 'go back' to view modules.",
            () =>
              setFeedback(
                "Tap to say a module title, then 'start quiz', or 'go back', or 'home'."
              )
          );
        }
      } else if (
        transcript.includes("go back") ||
        transcript.includes("view modules")
      ) {
        setCurrentPage("modules");
        setSelectedModuleForQuiz(null);
        initialAnnouncementMadeRef.current = false;
      } else if (transcript.includes("home")) {
        speakText("Returning to home page.", () => router.push("/"));
      } else {
        speakText(
          "Sorry, I didn't understand. Please tap and say 'start quiz', 'go back', or 'home'.",
          () => setFeedback("Tap to say 'start quiz', 'go back', or 'home'.")
        );
      }
    },
    [speakText, router, setCurrentPage, selectedModuleForQuiz, setSelectedModuleForQuiz]
  );

  const processModuleSelection = useCallback(
    (transcript: string) => {
      if (allModules && allModules.length > 0) {
        const matchedModule = findModuleByTranscript(transcript);

        if (matchedModule) {
          speakText(
            `You selected module: ${matchedModule.title}. Navigating to module content...`,
            () => {
              speakText(
                `Module description: ${matchedModule.description}. Say 'go back' to return to search.`
              );
              setFeedback(
                `Module selected: ${matchedModule.title}. Say 'go back'.`
              );
            }
          );
        } else {
          speakText(
            "I didn't recognize that as a command or a module title. Please tap again and say 'list modules', 'quiz', or a specific module title.",
            () =>
              setFeedback("Tap to select a module, say 'quiz', or 'list modules'.")
          );
        }
      } else {
        speakText(
          "No modules are currently available. Say 'home' to return to the main menu.",
          () => setFeedback("No modules available. Say 'home'.")
        );
      }
    },
    [allModules, speakText, findModuleByTranscript]
  );

  const processCommand = useCallback(
    (transcript: string) => {
      if (transcript.includes("home") || transcript.includes("go back")) {
        speakText("Returning to home page.", () => router.push("/"));
      } else if (
        transcript.includes("list modules") ||
        transcript.includes("modules")
      ) {
        if (allModules && allModules.length > 0) {
          const moduleTitles = allModules.map((m) => m.title).join(", then, ");
          speakText(
            `Here are the modules: ${moduleTitles}. Tap again and say the title of the module you want to select, or say 'quiz [module title]' to start a quiz for it.`,
            () =>
              setFeedback(
                "Tap to select a module or say 'quiz [module title]'."
              )
          );
        } else {
          speakText(
            "No modules found. Please say 'home' to return to the main menu.",
            () => setFeedback("No modules found. Say 'home'.")
          );
        }
      } else if (transcript.includes("quiz")) {
        const lowerTranscript = transcript.toLowerCase();
        let matchedModule: Module | undefined;

        const quizPrefix = "quiz ";
        if (lowerTranscript.startsWith(quizPrefix)) {
          const moduleNamePart = lowerTranscript.substring(quizPrefix.length);
          matchedModule = findModuleByTranscript(moduleNamePart);
        } else {
            matchedModule = allModules?.find((mod) =>
                lowerTranscript.includes(`quiz ${mod.title.toLowerCase()}`) ||
                (mod.alternativeTitles && mod.alternativeTitles.some((alt) =>
                    lowerTranscript.includes(`quiz ${alt.toLowerCase()}`)))
            );
        }

        if (matchedModule) {
            setSelectedModuleForQuiz(matchedModule);
            speakText(`Starting quiz for ${matchedModule.title}. Good luck!`, () => {
                router.push(`/quiz/${matchedModule._id}`);
            });
        } else if (lowerTranscript === "quiz") {
            speakText("Please specify which module you'd like to quiz, or say 'go back' to view available modules.", () => {
                setFeedback("Tap to say 'quiz [module title]', 'go back' or 'home'.");
                setCurrentPage("quiz_intro");
                initialAnnouncementMadeRef.current = false;
            });
        }
        else {
             speakText("I didn't recognize that quiz command. Please say 'quiz [module title]' or 'list modules'.", () => {
                setFeedback("Tap to say 'quiz [module title]' or 'list modules'.");
             });
        }
      } else {
        processModuleSelection(transcript);
      }
    },
    [allModules, router, speakText, setCurrentPage, findModuleByTranscript, setSelectedModuleForQuiz, processModuleSelection] // Added processModuleSelection
  );


  const startListening = useCallback(
    (context: "command" | "module_selection" | "quiz_command") => {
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

      let finalTranscript = "";

      recognition.onstart = () => {
        setIsListening(true);
        setFeedback("Listening...");
        finalTranscript = "";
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
          errorMessage =
            "Microphone not found or access denied. Please check your settings.";
        } else if (event.error === "not-allowed") {
          errorMessage =
            "Microphone access denied. Please allow microphone usage.";
        }

        speakText(errorMessage, () => {
          setFeedback(errorMessage);
          if (currentPage === "modules") {
            setFeedback(
              "Tap to say 'list modules', 'quiz', or a module title."
            );
          } else if (currentPage === "quiz_intro") {
            setFeedback("Tap to say 'start quiz', 'go back', or 'home'.");
          }
        });
      };

      recognition.onend = () => {
        setIsListening(false);
        if (finalTranscript) {
          const transcript = finalTranscript.toLowerCase().trim();
          setFeedback(`Heard: "${transcript}"`);

          if (context === "command") processCommand(transcript);
          else if (context === "module_selection")
            processModuleSelection(transcript);
          else if (context === "quiz_command") processQuizCommand(transcript);
        } else {
          let errorMessage = "No speech detected. Please tap and try again.";
          speakText(errorMessage, () => {
            setFeedback(errorMessage);
            if (currentPage === "modules") {
              setFeedback(
                "Tap to say 'list modules', 'quiz', or a module title."
              );
            } else if (currentPage === "quiz_intro") {
              setFeedback("Tap to say 'start quiz', 'go back', or 'home'.");
            }
          });
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    },
    [speakText, currentPage, allModules, processCommand, processModuleSelection, processQuizCommand]
  );

  useEffect(() => {
    if (
      voicesLoaded &&
      !isSpeaking &&
      !isListening &&
      !initialAnnouncementMadeRef.current
    ) {
      if (currentPage === "modules") {
        speakText(
          "Welcome to the search page. You can say 'list modules' to hear available modules, say 'quiz [module title]' to start a quiz for a specific module, or say a module title to select it. You can also say 'home' to return to the main menu.",
          () => {
            setFeedback(
              "Tap to say 'list modules', 'quiz [module title]', or a module title."
            );
            initialAnnouncementMadeRef.current = true;
          }
        );
      } else if (currentPage === "quiz_intro") {
        let quizIntroAnnouncement = "Welcome to the quiz section. ";
        if (selectedModuleForQuiz) {
          quizIntroAnnouncement += `You have selected ${selectedModuleForQuiz.title}. Tap and say 'start quiz' to begin.`;
        } else {
          quizIntroAnnouncement +=
            "To start a quiz, you must first select a module. You can say 'go back' to view modules, or 'home' to return to the main menu.";
        }

        speakText(quizIntroAnnouncement, () => {
          setFeedback("Tap to say 'start quiz', 'go back', or 'home'.");
          initialAnnouncementMadeRef.current = true;
        });
      }
    }
  }, [
    voicesLoaded,
    isSpeaking,
    isListening,
    speakText,
    currentPage,
    selectedModuleForQuiz,
  ]);

  const handleTap = () => {
    if (!voicesLoaded) {
      setFeedback("Loading speech capabilities. Please wait a moment.");
      return;
    }

    if (isSpeaking) {
      synthRef.current?.cancel();
      setFeedback("Speech stopped. Tap again to speak your command.");
      setIsSpeaking(false);
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setFeedback("Listening stopped. Tap again to speak.");
      setIsListening(false);
      return;
    }

    if (currentPage === "modules") {
      startListening("command");
    } else if (currentPage === "quiz_intro") {
      startListening("quiz_command");
    }
  };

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
        <h1 className="text-4xl font-extrabold text-white drop-shadow mb-8">
          {currentPage === "modules"
            ? "Search Modules"
            : `Quiz Introduction ${selectedModuleForQuiz ? `for ${selectedModuleForQuiz.title}` : ''}`}
        </h1>

        <p className="text-xl text-indigo-200 mt-4 mb-8 text-center px-4">
          {feedback}
        </p>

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

        {currentPage === "modules" && (
          <div className="w-full max-w-4xl px-4">
            <h2 className="text-3xl font-bold text-white mb-6 text-center">
              Available Modules
            </h2>
            {allModules === undefined && (
              <p className="text-lg text-indigo-300 text-center">
                Loading modules...
              </p>
            )}
            {allModules && allModules.length === 0 && (
              <p className="text-lg text-indigo-300 text-center">
                No modules found. Please create some!
              </p>
            )}
            {allModules && allModules.length > 0 && (
              <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-6">
                {allModules.map((module) => (
                  <li
                    key={module._id}
                    className="bg-gray-800 bg-opacity-70 backdrop-blur-sm rounded-xl p-6 shadow-xl hover:bg-gray-700 transition-all duration-300 ease-in-out border border-indigo-600 transform hover:-translate-y-1 hover:scale-102"
                  >
                    <h3 className="text-2xl font-bold text-indigo-300 mb-2">
                      {module.title}
                    </h3>
                    <p className="text-base text-gray-300 line-clamp-3">
                      {module.description}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {currentPage === "quiz_intro" && (
          <div className="w-full max-w-4xl px-4">
            <h2 className="text-3xl font-bold text-white mb-6 text-center">
              Ready to Test Your Knowledge?
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
              <div className="bg-gradient-to-r from-purple-800 to-indigo-800 rounded-xl p-8 shadow-2xl border border-purple-600 flex flex-col justify-between">
                <div>
                  <h3 className="text-3xl font-extrabold text-white mb-4">
                    Take a Quiz!
                  </h3>
                  <p className="text-lg text-purple-200 mb-6">
                    {selectedModuleForQuiz
                      ? `You are ready to quiz on: ${selectedModuleForQuiz.title}.`
                      : "Challenge yourself and reinforce your learning with our interactive quizzes. Select a module and dive into questions tailored to its content."}
                  </p>
                </div>
                <button
                  onClick={() => {
                    if (selectedModuleForQuiz) {
                      speakText(
                        `Starting quiz for ${selectedModuleForQuiz.title}. Good luck!`,
                        () => {
                          router.push(`/quiz/${selectedModuleForQuiz._id}`);
                        }
                      );
                    } else {
                      speakText(
                        "Please select a module first by saying its title. You can say 'go back' to view available modules.",
                        () =>
                          setFeedback(
                            "Tap to say a module title, then 'start quiz', or 'go back', or 'home'."
                          )
                      );
                    }
                  }}
                  className="bg-purple-500 hover:bg-purple-600 text-white font-bold py-3 px-6 rounded-full shadow-lg transition duration-300 ease-in-out transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-purple-500 mt-4"
                >
                  {selectedModuleForQuiz ? "Start Quiz Now" : "Select Module for Quiz"}
                </button>
              </div>

              <div className="bg-gray-800 bg-opacity-70 backdrop-blur-sm rounded-xl p-8 shadow-xl border border-gray-600 flex flex-col justify-between">
                <div>
                  <h3 className="text-3xl font-bold text-indigo-300 mb-4">
                    How It Works
                  </h3>
                  <ul className="text-lg text-gray-300 space-y-3 list-disc list-inside">
                    <li>Speak your answers or commands clearly.</li>
                    <li>Get immediate feedback on your performance.</li>
                    <li>Review incorrect answers to improve.</li>
                    <li>You can always go back to modules or home.</li>
                  </ul>
                </div>
                <div className="mt-6 text-center">
                  <p className="text-sm text-gray-400">
                    "Knowledge is power. Test yours!"
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 text-center">
              <button
                onClick={() =>
                  speakText(
                    "You can say 'start quiz', 'go back', or 'home'.",
                    () =>
                      setFeedback(
                        "Tap to say 'start quiz', 'go back', or 'home'."
                      )
                  )
                }
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-6 rounded-full shadow-lg transition duration-300 ease-in-out transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-indigo-500"
              >
                Tap to Speak Quiz Commands
              </button>
            </div>
          </div>
        )}

        <div className="fixed bottom-0 left-0 w-full bg-black bg-opacity-70 p-4 text-center text-white text-lg font-medium shadow-xl">
          Tap anywhere to speak.
        </div>
      </div>
    </>
  );
};

export default SearchPage;