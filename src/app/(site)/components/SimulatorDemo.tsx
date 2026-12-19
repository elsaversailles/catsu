"use client";

import { useEffect, useRef, useState } from "react";

const steps = [
  {
    id: 1,
    label: "Create bucket",
    field: "Bucket name",
    value: "my-portfolio-site",
    status: "typing",
  },
  {
    id: 2,
    label: "Block Public Access",
    field: "Block all public access",
    value: "Off",
    status: "clicking",
  },
  {
    id: 3,
    label: "Create",
    field: "",
    value: "",
    status: "clicking",
  },
];

export default function SimulatorDemo() {
  const [currentStep, setCurrentStep] = useState(0);
  const [mousePos, setMousePos] = useState({ x: 300, y: 180 });
  const [typedText, setTypedText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [showCheck, setShowCheck] = useState<number | null>(null);
  const [bucketName, setBucketName] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const targetRefs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentStep((prev) => (prev + 1) % (steps.length + 2));
    }, 3500);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (currentStep >= steps.length) {
      // Reset animation after showing completion
      if (currentStep === steps.length) {
        setBucketName("my-portfolio-site");
      } else {
        setMousePos({ x: 300, y: 180 });
        setTypedText("");
        setShowCheck(null);
        setBucketName("");
      }
      return;
    }

    const step = steps[currentStep];
    
    // Measure the real element for this step so the cursor tracks the layout
    const root = rootRef.current?.getBoundingClientRect();
    const el = targetRefs.current[currentStep]?.getBoundingClientRect();
    const target =
      root && el
        ? { x: el.left - root.left + el.width * 0.55, y: el.top - root.top + el.height * 0.6 }
        : { x: 200, y: 200 };
    const startTime = Date.now();
    const duration = 600;
    const startX = mousePos.x;
    const startY = mousePos.y;

    const animateMouse = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);

      setMousePos({
        x: startX + (target.x - startX) * eased,
        y: startY + (target.y - startY) * eased,
      });

      if (progress < 1) {
        requestAnimationFrame(animateMouse);
      } else {
        if (step.status === "typing") {
          setIsTyping(true);
          let charIndex = 0;
          const typeInterval = setInterval(() => {
            if (charIndex <= step.value.length) {
              setTypedText(step.value.slice(0, charIndex));
              charIndex++;
            } else {
              clearInterval(typeInterval);
              setIsTyping(false);
              setShowCheck(step.id);
            }
          }, 60);
        } else {
          setTimeout(() => setShowCheck(step.id), 200);
        }
      }
    };

    requestAnimationFrame(animateMouse);
  }, [currentStep]);

  const isComplete = currentStep >= steps.length;

  return (
    <div ref={rootRef} className="relative overflow-hidden rounded-xl border border-[#aab7b8] bg-[#f2f3f3] font-[family-name:var(--font-inter)] text-[#16191f] shadow-lg">
      {/* App Layout */}
      <div className="flex min-h-[440px]">
        {/* Main Content Area */}
        <div className="flex-1 bg-white p-6 sm:p-7">
          {/* Breadcrumb */}
          <div className="mb-4 text-xs text-[#5f6b6c]">
            <span className="text-[#5271d5]">Amazon S3</span>
            <span className="mx-1">/</span>
            <span className="text-[#5271d5]">Buckets</span>
            <span className="mx-1">/</span>
            <span className="text-[#5f6b6c]">Create bucket</span>
          </div>

          {/* Page Header */}
          <h1 className="text-xl font-semibold text-[#16191f]">Create bucket</h1>
          
          {isComplete ? (
            /* Success State */
            <div className="mt-6 rounded-lg border border-[#1d8102] bg-[#d6f59a] p-4">
              <div className="flex items-center gap-2">
                <svg className="size-5 text-[#1d8102]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-sm font-medium text-[#16191f]">
                  Created bucket &quot;{bucketName}&quot;
                </span>
              </div>
            </div>
          ) : (
            /* Form Content */
            <div className="mt-6 space-y-5">
              {/* Bucket Name Field */}
              <div className={`rounded-lg border p-4 transition-colors ${currentStep === 0 ? "border-[#5271d5] bg-[#f1f6ff]" : "border-[#aab7b8] bg-white"}`}>
                <label className="mb-2 block text-sm font-semibold text-[#16191f]">
                  Bucket name
                </label>
                <div ref={(n) => { targetRefs.current[0] = n; }} className="flex h-10 items-center rounded border border-[#aab7b8] bg-white px-2">
                  {currentStep === 0 && isTyping ? (
                    <span className="text-sm text-[#16191f]">
                      {typedText}
                      <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-[#5271d5]" />
                    </span>
                  ) : showCheck && showCheck >= 1 ? (
                    <span className="text-sm text-[#16191f]">my-portfolio-site</span>
                  ) : (
                    <span className="text-sm text-[#aab7b8]">myawesomebucket</span>
                  )}
                </div>
              </div>

              {/* Region Select */}
              <div className="rounded-lg border border-[#aab7b8] p-4">
                <label className="mb-2 block text-sm font-semibold text-[#16191f]">
                  AWS Region
                </label>
                <div className="flex h-10 items-center rounded border border-[#aab7b8] bg-white px-2 text-sm text-[#16191f]">
                  US East (N. Virginia) us-east-1
                </div>
              </div>

              {/* Block Public Access */}
              <div className={`rounded-lg border p-4 transition-colors ${currentStep === 1 ? "border-[#5271d5] bg-[#f1f6ff]" : "border-[#aab7b8] bg-white"}`}>
                <div ref={(n) => { targetRefs.current[1] = n; }} className="flex items-center gap-2">
                  <div className={`grid size-4 place-items-center rounded border ${showCheck && showCheck >= 2 ? "border-[#1d8102] bg-[#1d8102]" : "border-[#aab7b8] bg-white"}`}>
                    {showCheck && showCheck >= 2 ? (
                      <svg className="size-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    ) : null}
                  </div>
                  <span className="text-sm font-semibold text-[#16191f]">Block all public access</span>
                </div>
                <p className="mt-1.5 pl-6 text-xs text-[#5f6b6c]">Recommended. Turn off for static websites.</p>
              </div>

              {/* Create Button */}
              <button
                ref={(n) => { targetRefs.current[2] = n; }}
                type="button"
                className={`flex h-10 items-center justify-center rounded px-5 text-sm font-semibold transition-colors ${
                  currentStep === 2
                    ? "bg-[#5271d5] text-white"
                    : "bg-[#5271d5] text-white opacity-90"
                }`}
              >
                Create bucket
              </button>
            </div>
          )}
        </div>

        {/* Animated cursor */}
        {!isComplete && (
          <div
            className="pointer-events-none absolute z-10 transition-all duration-75"
            style={{
              left: mousePos.x,
              top: mousePos.y,
            }}
          >
            <svg className="size-4" viewBox="0 0 24 24" fill="none">
              <path
                d="M5.5 3.5L18 12L11.5 13L8.5 20.5L5.5 3.5Z"
                fill="white"
                stroke="#232f3e"
                strokeWidth="1.5"
              />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}
