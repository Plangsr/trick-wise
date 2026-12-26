"use client";

import {
  Award,
  BookOpen,
  Briefcase,
  Code2,
  Compass,
  GraduationCap,
  HeartPulse,
  Laptop,
  Layers,
  Lightbulb,
  MessageSquare,
  Sparkles,
  Sun,
  Wallet,
  Wrench,
} from "lucide-react";

interface CategoryIconProps {
  name?: string | null;
  className?: string;
}

export function CategoryIcon({ name, className = "h-4 w-4" }: CategoryIconProps) {
  switch (name) {
    case "GraduationCap":
      return <GraduationCap className={className} strokeWidth={1.75} />;
    case "Sun":
      return <Sun className={className} strokeWidth={1.75} />;
    case "Laptop":
      return <Laptop className={className} strokeWidth={1.75} />;
    case "HeartPulse":
      return <HeartPulse className={className} strokeWidth={1.75} />;
    case "Wallet":
      return <Wallet className={className} strokeWidth={1.75} />;
    case "MessageSquare":
      return <MessageSquare className={className} strokeWidth={1.75} />;
    case "BookOpen":
      return <BookOpen className={className} strokeWidth={1.75} />;
    case "Briefcase":
      return <Briefcase className={className} strokeWidth={1.75} />;
    case "Code2":
      return <Code2 className={className} strokeWidth={1.75} />;
    case "Lightbulb":
      return <Lightbulb className={className} strokeWidth={1.75} />;
    case "Wrench":
      return <Wrench className={className} strokeWidth={1.75} />;
    case "Award":
      return <Award className={className} strokeWidth={1.75} />;
    case "Sparkles":
      return <Sparkles className={className} strokeWidth={1.75} />;
    case "Compass":
      return <Compass className={className} strokeWidth={1.75} />;
    case "Layers":
    default:
      return <Layers className={className} strokeWidth={1.75} />;
  }
}
