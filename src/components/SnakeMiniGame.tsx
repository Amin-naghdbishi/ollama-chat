import React, { useEffect, useRef, useState, useCallback } from "react";
import { RotateCcw } from "lucide-react";

interface SnakeMiniGameProps {
  onExit?: () => void;
  isImageReady?: boolean;
  language?: "en" | "fa";
}

type Point = { x: number; y: number };
type Dir = "UP" | "DOWN" | "LEFT" | "RIGHT";

const GRID = 14;
const TICK_MS = 160;

function randomFood(snake: Point[]): Point {
  while (true) {
    const p = {
      x: Math.floor(Math.random() * GRID),
      y: Math.floor(Math.random() * GRID),
    };
    if (!snake.some((s) => s.x === p.x && s.y === p.y)) return p;
  }
}

export const SnakeMiniGame: React.FC<SnakeMiniGameProps> = ({
  onExit,
  isImageReady = false,
  language = "en",
}) => {
  const isFa = language === "fa";
  const initialSnake: Point[] = [
    { x: 7, y: 7 },
    { x: 6, y: 7 },
    { x: 5, y: 7 },
  ];

  const [snake, setSnake] = useState<Point[]>(initialSnake);
  const [food, setFood] = useState<Point>(() => randomFood(initialSnake));
  const [score, setScore] = useState(0);
  const [gameOver, setGameOver] = useState(false);

  const dirRef = useRef<Dir>("RIGHT");
  const nextDirRef = useRef<Dir>("RIGHT");
  const foodRef = useRef<Point>(food);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    foodRef.current = food;
  }, [food]);

  const setDirection = useCallback((newDir: Dir) => {
    const cur = dirRef.current;
    if (
      (newDir === "UP" && cur === "DOWN") ||
      (newDir === "DOWN" && cur === "UP") ||
      (newDir === "LEFT" && cur === "RIGHT") ||
      (newDir === "RIGHT" && cur === "LEFT")
    ) {
      return;
    }
    nextDirRef.current = newDir;
  }, []);

  const resetGame = useCallback(() => {
    const fresh: Point[] = [
      { x: 7, y: 7 },
      { x: 6, y: 7 },
      { x: 5, y: 7 },
    ];
    dirRef.current = "RIGHT";
    nextDirRef.current = "RIGHT";
    const nextFood = randomFood(fresh);
    setSnake(fresh);
    setFood(nextFood);
    foodRef.current = nextFood;
    setScore(0);
    setGameOver(false);
  }, []);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "arrowup" || k === "w") {
        e.preventDefault();
        setDirection("UP");
      } else if (k === "arrowdown" || k === "s") {
        e.preventDefault();
        setDirection("DOWN");
      } else if (k === "arrowleft" || k === "a") {
        e.preventDefault();
        setDirection("LEFT");
      } else if (k === "arrowright" || k === "d") {
        e.preventDefault();
        setDirection("RIGHT");
      }
    };
    window.addEventListener("keydown", onKeyDown, { passive: false });
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setDirection]);

  // Game loop
  useEffect(() => {
    if (gameOver) return;
    const id = setInterval(() => {
      dirRef.current = nextDirRef.current;
      setSnake((prev) => {
        const head = prev[0];
        let nx = head.x;
        let ny = head.y;
        if (dirRef.current === "UP") ny -= 1;
        else if (dirRef.current === "DOWN") ny += 1;
        else if (dirRef.current === "LEFT") nx -= 1;
        else if (dirRef.current === "RIGHT") nx += 1;

        // Wrap around edges for a relaxed casual feel
        nx = (nx + GRID) % GRID;
        ny = (ny + GRID) % GRID;

        if (prev.some((s) => s.x === nx && s.y === ny)) {
          setGameOver(true);
          return prev;
        }

        const next = [{ x: nx, y: ny }, ...prev];
        if (nx === foodRef.current.x && ny === foodRef.current.y) {
          setScore((sc) => sc + 1);
          const nf = randomFood(next);
          setFood(nf);
          foodRef.current = nf;
          return next;
        }
        next.pop();
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [gameOver]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const t = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 16 && Math.abs(dy) < 16) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      setDirection(dx > 0 ? "RIGHT" : "LEFT");
    } else {
      setDirection(dy > 0 ? "DOWN" : "UP");
    }
  };

  return (
    <div
      className="relative z-20 w-full h-full flex flex-col items-center justify-center p-3 gap-2 select-none"
      style={{
        backgroundColor: "color-mix(in srgb, var(--surface-raised) 88%, transparent)",
        touchAction: "none",
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Header row */}
      <div className="w-full max-w-[230px] flex items-center justify-between gap-2 text-[11.5px] font-mono text-[var(--text-2)]">
        <span className="tabular-nums truncate">
          {isImageReady
            ? isFa
              ? "تصویر آماده است"
              : "Image ready"
            : isFa
              ? `امتیاز: ${score}`
              : `Score: ${score}`}
        </span>
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            className={`px-2 py-0.5 rounded-[6px] cursor-pointer text-[11px] font-medium transition-transform active:scale-[0.96] shrink-0 ${
              isImageReady
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "bg-[var(--surface)] border border-[var(--border)] text-[var(--text-2)] hover:text-[var(--text)]"
            }`}
          >
            {isFa ? "خروج" : "Exit"}
          </button>
        )}
      </div>

      {/* Board */}
      <div
        dir="ltr"
        className="relative rounded-[var(--radius-control)] border border-[var(--border)] overflow-hidden"
        style={{
          width: "min(72%, 224px)",
          aspectRatio: "1 / 1",
          backgroundColor: "color-mix(in srgb, var(--canvas) 75%, transparent)",
          display: "grid",
          gridTemplateColumns: `repeat(${GRID}, 1fr)`,
          gridTemplateRows: `repeat(${GRID}, 1fr)`,
        }}
      >
        {Array.from({ length: GRID * GRID }).map((_, idx) => {
          const x = idx % GRID;
          const y = Math.floor(idx / GRID);
          const isHead = snake[0]?.x === x && snake[0]?.y === y;
          const isBody = !isHead && snake.some((s) => s.x === x && s.y === y);
          const isFood = food.x === x && food.y === y;
          return (
            <div
              key={idx}
              style={{
                borderRadius: isFood ? "9999px" : isHead || isBody ? "2px" : "0",
                margin: isFood ? "1.5px" : "0.5px",
                backgroundColor: isHead
                  ? "var(--accent)"
                  : isBody
                  ? "color-mix(in srgb, var(--accent) 68%, var(--text-2))"
                  : isFood
                  ? "var(--text)"
                  : "transparent",
                transition: "background-color 80ms linear",
              }}
            />
          );
        })}

        {gameOver && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 backdrop-blur-[1px]">
            <span className="text-[13px] font-medium text-white">
              {isFa ? "باختی!" : "Game Over"}
            </span>
            <button
              type="button"
              onClick={resetGame}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[11.5px] font-medium cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" strokeWidth={1.8} />
              <span>{isFa ? "دوباره" : "Retry"}</span>
            </button>
          </div>
        )}
      </div>

      {/* Compact touch buttons for mobile */}
      <div dir="ltr" className="grid grid-cols-3 gap-1 sm:hidden">
        <div />
        <button
          type="button"
          onClick={() => setDirection("UP")}
          className="w-8 h-7 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text-2)] text-[11px] active:bg-[var(--surface-active)]"
          aria-label="Up"
        >
          ▲
        </button>
        <div />
        <button
          type="button"
          onClick={() => setDirection("LEFT")}
          className="w-8 h-7 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text-2)] text-[11px] active:bg-[var(--surface-active)]"
          aria-label="Left"
        >
          ◀
        </button>
        <button
          type="button"
          onClick={() => setDirection("DOWN")}
          className="w-8 h-7 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text-2)] text-[11px] active:bg-[var(--surface-active)]"
          aria-label="Down"
        >
          ▼
        </button>
        <button
          type="button"
          onClick={() => setDirection("RIGHT")}
          className="w-8 h-7 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text-2)] text-[11px] active:bg-[var(--surface-active)]"
          aria-label="Right"
        >
          ▶
        </button>
      </div>
    </div>
  );
};
