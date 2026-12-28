import React, { useEffect, useRef, useState, useCallback } from "react";
import { RotateCcw } from "lucide-react";

interface SnakeMiniGameProps {
  onExit?: () => void;
  isImageReady?: boolean;
  language?: "en" | "fa";
}

type Point = { x: number; y: number };
type Dir = "UP" | "DOWN" | "LEFT" | "RIGHT";

const GRID = 16;
const TICK_MS = 155;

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
    { x: 8, y: 8 },
    { x: 7, y: 8 },
    { x: 6, y: 8 },
  ];

  const [snake, setSnake] = useState<Point[]>(initialSnake);
  const [food, setFood] = useState<Point>(() => randomFood(initialSnake));
  const [score, setScore] = useState(0);
  const [gameOver, setGameOver] = useState(false);

  const dirRef = useRef<Dir>("RIGHT");
  const nextDirRef = useRef<Dir>("RIGHT");
  const foodRef = useRef<Point>(food);
  const headRef = useRef<Point>(initialSnake[0]);
  const boardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    foodRef.current = food;
  }, [food]);

  useEffect(() => {
    if (snake[0]) headRef.current = snake[0];
  }, [snake]);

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
      { x: 8, y: 8 },
      { x: 7, y: 8 },
      { x: 6, y: 8 },
    ];
    dirRef.current = "RIGHT";
    nextDirRef.current = "RIGHT";
    headRef.current = fresh[0];
    const nextFood = randomFood(fresh);
    setSnake(fresh);
    setFood(nextFood);
    foodRef.current = nextFood;
    setScore(0);
    setGameOver(false);
  }, []);

  // Keyboard controls (Arrow keys / WASD)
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

  // Click / tap anywhere on the board to steer toward that point relative to the snake head
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (gameOver) return;
    const target = e.target as HTMLElement;
    if (target.closest("button")) return;
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    const clickX = (e.clientX - rect.left) / rect.width;
    const clickY = (e.clientY - rect.top) / rect.height;
    const headX = (headRef.current.x + 0.5) / GRID;
    const headY = (headRef.current.y + 0.5) / GRID;

    const dx = clickX - headX;
    const dy = clickY - headY;
    if (Math.abs(dx) < 0.02 && Math.abs(dy) < 0.02) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      setDirection(dx > 0 ? "RIGHT" : "LEFT");
    } else {
      setDirection(dy > 0 ? "DOWN" : "UP");
    }
  };

  return (
    <div
      ref={boardRef}
      dir="ltr"
      onPointerDown={handlePointerDown}
      className="relative z-20 w-full h-full overflow-hidden select-none cursor-pointer"
      style={{
        backgroundColor: "color-mix(in srgb, var(--surface-raised) 92%, var(--canvas))",
        touchAction: "none",
      }}
    >
      {/* Full-bleed game grid */}
      <div
        className="w-full h-full"
        style={{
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
                borderRadius: isFood ? "9999px" : isHead || isBody ? "3px" : "0",
                margin: isFood ? "15%" : "1px",
                backgroundColor: isHead
                  ? "var(--accent)"
                  : isBody
                  ? "color-mix(in srgb, var(--accent) 68%, var(--text-2))"
                  : isFood
                  ? "var(--text)"
                  : "transparent",
                transition: "background-color 70ms linear",
              }}
            />
          );
        })}
      </div>

      {/* Floating minimal top HUD */}
      <div
        dir={isFa ? "rtl" : "ltr"}
        className="absolute inset-x-0 top-0 p-2 flex items-center justify-between gap-2 pointer-events-none"
      >
        <span className="px-2 py-0.5 rounded-full bg-black/45 text-white/90 text-[11px] font-mono tabular-nums">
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
            onClick={(e) => {
              e.stopPropagation();
              onExit();
            }}
            className={`pointer-events-auto px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition-transform active:scale-[0.96] ${
              isImageReady
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "bg-black/45 text-white/90 hover:bg-black/65"
            }`}
          >
            {isFa ? "خروج" : "Exit"}
          </button>
        )}
      </div>

      {gameOver && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-black/55 backdrop-blur-[2px]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="text-[14px] font-medium text-white">
            {isFa ? `پایان بازی · امتیاز ${score}` : `Game Over · ${score}`}
          </span>
          <button
            type="button"
            onClick={resetGame}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.8} />
            <span>{isFa ? "شروع مجدد" : "Retry"}</span>
          </button>
        </div>
      )}
    </div>
  );
};
