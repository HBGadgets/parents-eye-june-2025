"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useNavigationStore } from "@/store/navigationStore";
import { useSidebar } from "@/components/ui/sidebar";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from "@/components/ui/navigation-menu";
import { ProfileDropdown } from "@/components/ProfileDropdown";
import { useNotificationStore } from "@/store/notificationStore";
import { NotificationSheet } from "./NotificationDropdown";
import { Menu, X, Sparkles } from "lucide-react";
import { useAiChatBotStore } from "@/store/aiChatBotStore";
import { useAuthStore } from "@/store/authStore";
import { UserRole, getAccessibleSidebarItems, getSectionFromPath } from "@/util/navigationAccess";
import { FrameSequencePlayer } from "@/components/ui/FrameSequencePlayer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const SHOW_SIDEBAR_SECTIONS = [
  "Master",
  "School",
  "Reports",
  "Support",
];

export function Navbar() {
  const pathname = usePathname();
  const activeSection = useNavigationStore((state) => state.activeSection);
  const setActiveSection = useNavigationStore(
    (state) => state.setActiveSection
  );
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    setMounted(true);
  }, []);

  const { setOpen, setOpenMobile, isMobile, state } = useSidebar();
  const isCollapsed = state === "collapsed";
  const { notifications } = useNotificationStore();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const { isOpen: isAiChatBotOpen, toggleOpen: toggleAiChatBot } =
    useAiChatBotStore();
  const { access, fullAccess, role } = useAuthStore();

  const navigationMap: Record<string, string> = {
    Dashboard: "/dashboard",
    "Incident Management": "/dashboard/incident-management",
    Maintenance: `${process.env.NEXT_PUBLIC_MAINTENANCE_URL}`,
    "Basic Maintenance": "/dashboard/basic-maintenance",
    Geofence: "/dashboard/school/geofence",
    Notifications: "/dashboard/users/notification",
  };

  const navSections = React.useMemo(
    () => [
      "Dashboard",
      "Master",
      "School",
      "Reports",
      "Incident Management",
      "Maintenance",
      // "Basic Maintenance",
      "Support",
    ],
    []
  );

  const isSectionAccessible = React.useCallback(
    (section: string) => {
      if (fullAccess || role === "superAdmin") return true;

      switch (section) {
        case "Dashboard":
        case "Incident Management":
        case "Maintenance":
        case "Basic Maintenance":
        case "Support":
          return true;
        case "Master":
        case "School":
        case "Reports": {
          const items = getAccessibleSidebarItems(
            section,
            (role as UserRole) || null,
            access,
            fullAccess
          );
          return items.length > 0;
        }
        default:
          return true;
      }
    },
    [access, fullAccess, role]
  );


  const visibleNavSections = React.useMemo(() => {
    return navSections.filter(isSectionAccessible);
  }, [navSections, isSectionAccessible]);

  React.useEffect(() => {
    if (activeSection && !visibleNavSections.includes(activeSection)) {
      setActiveSection("Dashboard");
    }
  }, [activeSection, visibleNavSections, setActiveSection]);

  React.useEffect(() => {
    const detected = getSectionFromPath(pathname);
    if (detected && detected !== "Dashboard") {
      setActiveSection(detected);
    } else if (pathname === "/dashboard") {
      if (!SHOW_SIDEBAR_SECTIONS.includes(activeSection)) {
        setActiveSection("Dashboard");
      }
    }
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleNavClick = React.useCallback(
    (section: string) => {
      setMobileMenuOpen(false);
      if (
        section === "Dashboard" ||
        section === "Incident Management" ||
        section === "Basic Maintenance"
      ) {
        setActiveSection(section);
        setOpenMobile(false);
        setOpen(false);
      } else if (section === "Maintenance") {
        setActiveSection(section);
        setOpenMobile(false);
        setOpen(false);
      } else {
        setActiveSection(section);
        if (isMobile) {
          setOpenMobile(true);
        } else {
          setOpen(true);
        }
      }
    },
    [setActiveSection, setOpen, setOpenMobile, isMobile]
  );

  const currentSection =
    mounted && activeSection && activeSection !== "Dashboard"
      ? activeSection
      : getSectionFromPath(pathname);

  const hasSidebar = SHOW_SIDEBAR_SECTIONS.includes(currentSection);
  const showNavbarLogo = !hasSidebar || (mounted ? isCollapsed : false);

  return (
    <div className="w-full h-14 md:h-16 flex items-center justify-between relative px-2 sm:px-4 bg-primary border-b border-yellow-600/20">
      {/* Left: Mobile Menu Button & Collapsed Logo */}
      <div className="flex items-center gap-2 z-[9999]">
        {/* Mobile Menu Button - visible only on small screens */}
        <div className="md:hidden flex items-center">
          <DropdownMenu open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <DropdownMenuTrigger asChild>
              <button
                className="p-2 rounded-md hover:bg-yellow-500/20 transition-colors cursor-pointer"
                aria-label="Toggle menu"
              >
                {mobileMenuOpen ? (
                  <X className="h-5 w-5 text-yellow-900" />
                ) : (
                  <Menu className="h-5 w-5 text-yellow-900" />
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="w-48 bg-primary border-yellow-600/20"
            >
              {visibleNavSections.map((section) => (
                <DropdownMenuItem
                  key={section}
                  className="cursor-pointer font-semibold text-yellow-900 hover:bg-yellow-500/20 focus:bg-yellow-500/20"
                  asChild
                >
                  {SHOW_SIDEBAR_SECTIONS.includes(section) ? (
                    <button
                      type="button"
                      className="w-full text-left"
                      onClick={() => handleNavClick(section)}
                    >
                      {section}
                    </button>
                  ) : (
                    <Link
                      href={navigationMap[section] || "#"}
                      onClick={() => handleNavClick(section)}
                    >
                      {section}
                    </Link>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Logo - visible when sidebar is collapsed or when section has no sidebar */}
        {showNavbarLogo && (
          <div
            className={`flex items-center animate-in fade-in duration-200 ${
              hasSidebar
                ? "ml-10 sm:ml-12 md:ml-14"
                : "ml-0 sm:ml-1"
            }`}
          >
            <Link
              href="/dashboard"
              onClick={() => handleNavClick("Dashboard")}
              className="flex items-center"
            >
              <Image
                width={168}
                height={52}
                src="/logo-navbar.svg"
                alt="ParentsEye"
                priority
                className="block h-10 sm:h-11 md:h-[52px] w-auto object-contain cursor-pointer"
              />
            </Link>
          </div>
        )}
      </div>

      {/* Desktop nav links - absolutely centered horizontally and vertically */}
      <div className="hidden md:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 items-center z-[9999] max-w-[calc(100%-160px)]">
        <NavigationMenu className="max-w-full">
          <NavigationMenuList className="flex-nowrap justify-center gap-0.5 sm:gap-1 xl:gap-1.5">
            {visibleNavSections.map((section) => {
              const isActive =
                currentSection === section ||
                (section === "Basic Maintenance" &&
                  pathname === "/dashboard/basic-maintenance") ||
                (section === "Incident Management" &&
                  pathname.startsWith("/dashboard/incident-management")) ||
                (section === "Dashboard" &&
                  pathname === "/dashboard" &&
                  !SHOW_SIDEBAR_SECTIONS.includes(currentSection));
              return (
                <NavigationMenuItem key={section}>
                  <NavigationMenuLink
                    asChild
                    className={cn(
                      "text-xs xl:text-sm px-1.5 sm:px-2 xl:px-2.5 py-1 xl:py-1.5 whitespace-nowrap font-semibold hover:font-bold transition-colors duration-200 focus:font-bold rounded-md cursor-pointer",
                      isActive
                        ? "bg-yellow-500/30 text-yellow-950 font-bold"
                        : "hover:bg-yellow-500/20 text-yellow-900"
                    )}
                  >
                    {SHOW_SIDEBAR_SECTIONS.includes(section) ? (
                      <button
                        type="button"
                        onClick={() => handleNavClick(section)}
                        className="cursor-pointer"
                      >
                        {section}
                      </button>
                    ) : (
                      <Link
                        href={navigationMap[section] || "#"}
                        onClick={() => handleNavClick(section)}
                      >
                        {section === "Incident Management" ? (
                          <>
                            <span className="hidden xl:inline">Incident Management</span>
                            <span className="xl:hidden">Incident</span>
                          </>
                        ) : section === "Basic Maintenance" ? (
                          <>
                            <span className="hidden xl:inline">Basic Maintenance</span>
                            <span className="xl:hidden">Basic Maint.</span>
                          </>
                        ) : (
                          section
                        )}
                      </Link>
                    )}
                  </NavigationMenuLink>
                </NavigationMenuItem>
              );
            })}
          </NavigationMenuList>
        </NavigationMenu>
      </div>

      {/* Right: AI Chatbot, NotificationSheet, Profile dropdown */}
      <div className="flex items-center gap-2 sm:gap-3.5 ml-auto z-[9999]">
        {/* AI Chatbot Button */}
        <span className="relative isolate inline-flex shrink-0">
        {/* Pulse halo behind the pill; paused while the assistant is open */}
        {!isAiChatBotOpen && (
          <span
            aria-hidden="true"
            className="ask-ai-pulse pointer-events-none absolute inset-0 -z-10 rounded-full bg-amber-500/60"
          />
        )}
        <button
          type="button"
          onClick={toggleAiChatBot}
          aria-pressed={isAiChatBotOpen}
          className={cn(
            "group relative isolate overflow-hidden h-10 sm:h-11 pl-0.5 pr-4 sm:pr-5 rounded-full cursor-pointer flex items-center gap-2 shrink-0",
            "bg-yellow-950 text-amber-50 ring-1 ring-inset ring-amber-300/25",
            "shadow-[0_2px_8px_-2px_rgba(66,32,6,0.55)]",
            "hover:bg-yellow-900 hover:shadow-[0_6px_16px_-4px_rgba(66,32,6,0.6)]",
            "active:scale-[0.98]",
            "transition-[transform,background-color,box-shadow] duration-150 ease-out",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-primary",
            isAiChatBotOpen &&
              "bg-yellow-900"
          )}
          title="parentseye.ai Assistant"
          aria-label="Toggle parentseye.ai Assistant"
        >
          {/* Slow shine across the pill; stopped when the user prefers reduced motion */}
          <span
            aria-hidden="true"
            className="ask-ai-shine pointer-events-none absolute inset-y-0 left-0 -z-10 w-1/3 bg-gradient-to-r from-transparent via-amber-100/20 to-transparent"
          />
          <span className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white shadow-inner shrink-0">
            <FrameSequencePlayer
              frameCount={60}
              framePrefix="/background-remover/"
              fps={35}
              mode="pingpong"
              paddingRatio={0.98}
              className="w-8 h-8 sm:w-9 sm:h-9 object-contain pointer-events-none"
            />
          </span>
          <span className="text-sm sm:text-base font-semibold whitespace-nowrap leading-none">
            Ask AI
          </span>
        </button>
        </span>

        <NotificationSheet />
        <ProfileDropdown />
      </div>
    </div>
  );
}

