import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(amount: number, currency: string = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount)
}

export function formatDate(date: Date | string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(date))
}

export function getInitials(name: string): string {
  return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str
  return str.slice(0, length) + '...'
}

export function getOpportunityColor(score: number): string {
  if (score >= 90) return 'text-red-600 bg-red-50'
  if (score >= 80) return 'text-orange-600 bg-orange-50'
  if (score >= 65) return 'text-yellow-600 bg-yellow-50'
  if (score >= 50) return 'text-blue-600 bg-blue-50'
  return 'text-gray-600 bg-gray-50'
}

export function getPriorityColor(priority: string): string {
  switch (priority) {
    case 'HOT': return 'bg-red-500 text-white'
    case 'HIGH': return 'bg-orange-500 text-white'
    case 'MEDIUM': return 'bg-yellow-500 text-white'
    case 'LOW': return 'bg-blue-500 text-white'
    default: return 'bg-gray-500 text-white'
  }
}

export function getStatusColor(status: string): string {
  switch (status) {
    case 'WON': return 'bg-green-100 text-green-800'
    case 'MEETING': return 'bg-purple-100 text-purple-800'
    case 'INTERESTED': return 'bg-blue-100 text-blue-800'
    case 'CONTACTED': return 'bg-yellow-100 text-yellow-800'
    case 'REPLIED': return 'bg-cyan-100 text-cyan-800'
    case 'LOST': return 'bg-red-100 text-red-800'
    case 'DO_NOT_CONTACT': return 'bg-gray-100 text-gray-800'
    default: return 'bg-gray-100 text-gray-800'
  }
}
