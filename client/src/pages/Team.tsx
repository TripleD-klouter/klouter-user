import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Users, UserPlus, Mail, Settings, Shield } from "lucide-react";
import { useUser } from "@clerk/clerk-react";

export default function Team() {
  const { user } = useUser();

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Team</h2>
          <p className="text-muted-foreground">
            Manage team members and their permissions
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button data-testid="button-invite-member">
            <UserPlus className="mr-2 h-4 w-4" />
            Invite Member
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Members</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">1</div>
            <p className="text-xs text-muted-foreground">
              You (Owner)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Invites</CardTitle>
            <Mail className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">0</div>
            <p className="text-xs text-muted-foreground">
              Pending invitations
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Admins</CardTitle>
            <Shield className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">1</div>
            <p className="text-xs text-muted-foreground">
              Admin users
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Publishers</CardTitle>
            <Settings className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">0</div>
            <p className="text-xs text-muted-foreground">
              Content creators
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Team Members</CardTitle>
            <CardDescription>
              Manage your team members and their access levels
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* Current User */}
              <div className="flex items-center justify-between p-4 border rounded-lg" data-testid="member-current-user">
                <div className="flex items-center space-x-4">
                  <Avatar>
                    <AvatarImage src={user?.imageUrl} />
                    <AvatarFallback>
                      {user?.firstName?.[0]}{user?.lastName?.[0]}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <h4 className="text-sm font-medium">
                      {user?.firstName} {user?.lastName}
                    </h4>
                    <p className="text-sm text-muted-foreground">
                      {user?.emailAddresses[0]?.emailAddress}
                    </p>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <Badge variant="default">Owner</Badge>
                  <Badge variant="secondary">Admin</Badge>
                </div>
              </div>

              {/* Empty State */}
              <div className="text-center py-8 text-muted-foreground">
                <Users className="mx-auto h-12 w-12 mb-4" />
                <h3 className="text-lg font-medium mb-2">No Additional Team Members</h3>
                <p className="text-sm mb-4">Invite team members to collaborate on your social media management.</p>
                <Button variant="outline" data-testid="button-invite-first-member">
                  <UserPlus className="mr-2 h-4 w-4" />
                  Invite Your First Team Member
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Roles & Permissions</CardTitle>
            <CardDescription>
              Understanding team roles and what they can do
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-start space-x-4">
                <Badge variant="default">Owner</Badge>
                <div>
                  <h4 className="text-sm font-medium">Full Access</h4>
                  <p className="text-sm text-muted-foreground">
                    Can manage team, billing, integrations, and all content
                  </p>
                </div>
              </div>
              <div className="flex items-start space-x-4">
                <Badge variant="secondary">Admin</Badge>
                <div>
                  <h4 className="text-sm font-medium">Administrative Access</h4>
                  <p className="text-sm text-muted-foreground">
                    Can manage team members, integrations, and all content
                  </p>
                </div>
              </div>
              <div className="flex items-start space-x-4">
                <Badge variant="outline">Publisher</Badge>
                <div>
                  <h4 className="text-sm font-medium">Content Creation</h4>
                  <p className="text-sm text-muted-foreground">
                    Can create, edit, and publish content across connected platforms
                  </p>
                </div>
              </div>
              <div className="flex items-start space-x-4">
                <Badge variant="outline">Viewer</Badge>
                <div>
                  <h4 className="text-sm font-medium">Read-Only Access</h4>
                  <p className="text-sm text-muted-foreground">
                    Can view analytics and content but cannot create or edit
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}