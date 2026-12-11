import { Role } from '../enums/role.enum';
import { UserStatus } from '../enums/user-status.enum';
import { ProviderType } from '../enums/provider-type.enum';

export interface AuthUser {
  userId: string;
  email: string;
  role: Role;
  status: UserStatus;
  sessionId: string;
  mustChangePassword: boolean;
  emailVerified: boolean;
  providerType?: ProviderType;
  providerId?: string;
}

export interface JwtPayload {
  sub: string;
  sid: string;
  role: Role;
}
